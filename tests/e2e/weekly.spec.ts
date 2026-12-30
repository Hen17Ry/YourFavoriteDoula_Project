import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import pause from '../../i18n/pages/pause.fr.json' with { type: 'json' }
import stop from '../../i18n/pages/arret-messages.fr.json' with { type: 'json' }
import offline from '../../i18n/pages/hors-connexion.fr.json' with { type: 'json' }
import text from '../../i18n/pages/semaine.fr.json' with { type: 'json' }
import fr from '../texts'
import { randomToken, sha256 } from '../../server/utils/crypto'
import { db, giveProgram } from '../db/factories'
import type { Client } from './client'
import { BASE, dropMails, loginMother } from './client'
import { checkScreen, openMenu } from './screen'
import { expect, startTunnel, test } from './test'

const captures = 'design/captures/etape9'
test.use({ timezoneId: 'Europe/Paris', colorScheme: 'light' })
test.describe.configure({ mode: 'parallel', timeout: 180_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const DAY = 86_400_000, after = (ms: number) => new Date(Date.now() + ms)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function check(page: Page, name: string) {
  await checkScreen(page, `${captures}/${name}`)
  const size = page.viewportSize()!
  if (size.width < 1440) return
  await page.setViewportSize({ width: 768, height: 1024 })
  await checkScreen(page, `${captures}/${name}`)
  await page.setViewportSize(size)
}
const cookie = (client: Client) => ({ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' as const })
const enter = async (page: Page, client: Client, path: string) => {
  await page.context().clearCookies()
  await page.context().addCookies([cookie(client)])
  await page.goto(path, { waitUntil: 'networkidle' })
}
async function claire() {
  const { client, user } = await loginMother()
  await db.user.update({ where: { id: user.id }, data: { firstName: 'Claire' } })
  await giveProgram(user.id)
  await dropMails(user.email)
  return { client, user }
}
/** Un message déjà reçu, avec le lien d'arrêt de son e-mail. */
async function receive(userId: string) {
  const message = await db.weeklyMessage.upsert({ where: { stage_week: { stage: 'PREGNANCY', week: 5 } }, update: {}, create: { stage: 'PREGNANCY', week: 5, translations: { create: { locale: 'FR', title: 'À VALIDER : l’idée de la semaine', body: 'Ce message est un exemple. Il montre la place d’une seule idée, en trois phrases courtes. Le vrai texte sera relu par un soignant.', action: 'À VALIDER : une seule petite chose à faire.', link: '/espace/programme' } } } })
  const token = randomToken()
  await db.weeklyMessageDelivery.create({ data: { userId, weeklyMessageId: message.id, channel: 'EMAIL', status: 'SENT', sentAt: new Date(), tokenHash: sha256(token) } })
  return token
}

test('sans date, puis avec : elle choisit le canal, le jour et le moment, et retrouve son message', async ({ page }) => {
  const { client, user } = await claire()
  await enter(page, client, '/espace')
  await expect(page.getByText(fr.mother.rows.dateText)).toBeVisible()
  await check(page, '20-accueil-sans-date')
  await page.getByRole('link', { name: fr.mother.rows.date }).click()
  await expect(page.getByRole('checkbox', { name: fr.account.journey.consent })).toBeVisible()

  await db.consent.create({ data: { userId: user.id, type: 'HEALTH_DATA', textVersion: 'test', grantedAt: new Date() } })
  await db.journey.create({ data: { userId: user.id, dueDate: new Date(after(70 * DAY).toISOString().slice(0, 10)) } })
  await page.goto('/espace', { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.mother.rows.choiceText)).toBeVisible()
  await page.getByRole('link', { name: fr.mother.rows.choice }).click()
  await expect(page.getByRole('radio', { name: text.email })).toBeVisible()
  await page.getByLabel(text.day, { exact: true }).selectOption('4')
  await page.getByLabel(text.moment, { exact: true }).selectOption('EVENING')
  await check(page, '21-reglage')
  await button(page, fr.account.save).click()
  await expect(page.getByText('Par e-mail, le jeudi.')).toBeVisible()
  expect(await db.messagePreference.findUniqueOrThrow({ where: { userId: user.id } })).toMatchObject({ choice: 'EMAIL', weekday: 4, moment: 'EVENING' })

  await receive(user.id)
  await page.goto('/espace', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: 'À VALIDER : l’idée de la semaine' })).toBeVisible()
  await check(page, '22-accueil-message')
  await dropMails(user.email)
})

test('l\'appareil refuse les notifications : rien ne change, et rien n\'est demandé avant son geste', async ({ page }) => {
  const { client, user } = await claire()
  await page.addInitScript(() => {
    const asked: string[] = []
    Object.assign(window, { asked, PushManager: Object, Notification: { requestPermission: async () => (asked.push('oui'), 'denied') } })
  })
  await enter(page, client, '/espace/compte?ouvrir=semaine')
  const push = page.getByRole('radio', { name: text.push })
  await push.check()
  expect(await page.evaluate(() => (window as unknown as { asked: string[] }).asked)).toEqual([])
  await button(page, fr.account.save).click()
  await expect(page.getByText(text.pushRefused)).toBeVisible()
  expect(await db.messagePreference.count({ where: { userId: user.id } })).toBe(0)
  await check(page, '23-notification-refusee')
  await dropMails(user.email)
})

test('arrêt depuis l\'e-mail : ouvrir la page n\'arrête rien, un geste suffit, sans connexion', async ({ page }) => {
  const { user } = await claire()
  await db.messagePreference.create({ data: { userId: user.id, choice: 'EMAIL', weekday: 2, moment: 'MORNING' } })
  const token = await receive(user.id), choice = async () => (await db.messagePreference.findUniqueOrThrow({ where: { userId: user.id } })).choice
  await page.goto(`/arret-messages#${token}`, { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: stop.title })).toBeVisible()
  // Le jeton quitte l'adresse aussitôt, et l'ouverture seule ne change rien
  await expect(page).toHaveURL(/\/arret-messages$/)
  expect(await choice()).toBe('EMAIL')
  await expect(page.locator('img')).toHaveCount(0)
  await check(page, '24-arret')
  await button(page, stop.submit).press('Enter')
  await expect(page.getByRole('heading', { name: stop.done })).toBeVisible()
  expect(await choice()).toBe('NONE')
  await check(page, '25-arret-fait')
  await page.goto('/arret-messages', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: stop.expired })).toBeVisible()
  await check(page, '26-arret-lien-incomplet')
})

test('les numéros seuls, sans JavaScript', async ({ browser }) => {
  const { width, height } = test.info().project.use.viewport!
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE, ignoreHTTPSErrors: true, viewport: { width, height } })
  const page = await context.newPage()
  await page.goto('/numeros')
  await expect(page.locator('#off')).toBeHidden()
  await page.locator('label[for=pays-be]').click()
  await expect(page.locator('.be a[href="tel:112"]')).toBeVisible()
  await expect(page.locator('.fr a').first()).toBeHidden()
  await context.close()
})

test('sans connexion : les numéros, et rien de privé dans la mémoire du navigateur', async ({ playwright, browserName }) => {
  const { client, user } = await claire()
  // Chromium vérifie à part le certificat d'un service worker : le certificat de test est accepté ici, dans ce navigateur seulement
  const browser = await playwright[browserName].launch(browserName === 'chromium' ? { args: ['--ignore-certificate-errors'] } : {})
  // Son propre tunnel : l'arrêter coupe vraiment le réseau, service worker compris
  const tunnel = await startTunnel()
  const { viewport, userAgent, isMobile, hasTouch } = test.info().project.use
  const context = await browser.newContext({ serviceWorkers: 'allow', baseURL: BASE, ignoreHTTPSErrors: true, proxy: tunnel.proxy, viewport, userAgent, hasTouch, timezoneId: 'Europe/Brussels', locale: 'fr-FR', ...browserName === 'firefox' ? {} : { isMobile } })
  await context.addCookies([cookie(client)])
  const page = await context.newPage()
  await page.goto('/espace', { waitUntil: 'networkidle' })
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 20_000 }).toBe('activated')
  for (const path of ['/espace/messages', '/espace/carnet', '/espace/carnet/naissance', '/espace/compte', '/espace']) await page.goto(path, { waitUntil: 'networkidle' })
  const kept = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(({ url }) => new URL(url).pathname)))).flat())
  expect(await kept()).toEqual(['/numeros'])

  // La pause marche avec lui, et ne laisse rien non plus
  await page.goto('/espace/pause', { waitUntil: 'networkidle' })
  await button(page, pause.ask.confirm).click()
  await expect(page.getByRole('heading', { name: pause.home.title })).toBeVisible()
  expect(await kept()).toEqual(['/numeros'])

  // Déconnectée : toujours rien d'elle
  await openMenu(page)
  await button(page, fr.auth.logout).click()
  await page.waitForURL(url => !url.pathname.startsWith('/espace'))
  expect(await kept()).toEqual(['/numeros'])

  tunnel.stop()
  await page.goto('/espace/rendez-vous').catch(() => {})
  await expect(page.getByRole('heading', { name: offline.title })).toBeVisible()
  await expect(page.getByText(offline.offline)).toBeVisible()
  // Le pays de l'appareil est déjà choisi. Dans Firefox, Playwright ne change pas le fuseau d'un service worker.
  if (browserName === 'firefox') await page.locator('label[for=pays-be]').click()
  await expect(page.locator('#pays-be')).toBeChecked()
  await expect(page.locator('.be a[href="tel:112"]')).toBeVisible()
  await checkScreen(page, `${captures}/27-hors-connexion`)
  expect(await page.content()).not.toContain('Claire')
  await browser.close()
  await dropMails(user.email)
})
