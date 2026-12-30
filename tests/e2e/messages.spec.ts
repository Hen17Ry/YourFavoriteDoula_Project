import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import { reassignClient } from '../../server/utils/departure'
import { createMessage, createOffer, createUser, db, redis } from '../db/factories'
import type { Client } from './client'
import { BASE, dropMails, loginDoula, loginMother } from './client'
import { checkScreen, openMenu } from './screen'
import { test as shared } from './agenda'
import { expect, test } from './test'

const captures = 'design/captures/etape8'
test.use({ timezoneId: 'Europe/Paris', colorScheme: 'light' })
test.describe.configure({ mode: 'parallel', timeout: 180_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const m = fr.messages, d = fr.doula.messages
const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR
const after = (ms: number) => new Date(Date.now() + ms)
async function check(page: Page, name: string) {
  await checkScreen(page, `${captures}/${name}`)
  const size = page.viewportSize()!
  if (size.width < 1440) return
  await page.setViewportSize({ width: 768, height: 1024 })
  await checkScreen(page, `${captures}/${name}`)
  await page.setViewportSize(size)
}
const enter = async (page: Page, client: Client, path: string) => {
  await page.waitForLoadState('networkidle')
  await page.context().clearCookies()
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(path, { waitUntil: 'networkidle' })
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page) => page.locator('#message')
const rename = (id: string, firstName: string) => db.user.update({ where: { id }, data: { firstName } })
async function follow(motherId: string, doulaId: string) {
  const offer = await createOffer()
  return db.enrollment.create({ data: { userId: motherId, offerId: offer.id, doulaId, includedAppointments: 5, startsAt: after(-DAY), endsAt: after(150 * DAY) } })
}
/** Une mère, Claire, suivie par Awa. */
async function pair() {
  const mother = await loginMother(), doula = await rename((await createUser('DOULA')).id, 'Awa')
  await rename(mother.user.id, 'Claire')
  const access = await follow(mother.user.id, doula.id)
  return { ...mother, doula, access, thread: { motherId: mother.user.id, doulaId: doula.id } }
}
const say = (thread: { motherId: string, doulaId: string }, senderId: string, text: string, ago: number, isRead = true) =>
  createMessage({ ...thread, senderId, text, createdAt: after(-ago), ...isRead ? { readAt: after(-ago + 1000) } : {} })

test('la mère écrit, corrige, et le texte piégé reste du texte', async ({ page }) => {
  const { client, user, thread, doula } = await pair()
  const alerts: string[] = []
  page.on('dialog', dialog => alerts.push(dialog.message()))
  await enter(page, client, '/espace/messages')
  // Toujours au-dessus du champ : pas une urgence, et le chemin vers les signes d'alerte
  await expect(page.locator('.composer .urgent')).toContainText(m.urgent)
  await expect(page.locator('.composer .urgent a')).toHaveAttribute('href', '/signes-alerte')
  await expect(page.locator('.delay')).toContainText('Awa répond du lundi au vendredi, en général sous 24 heures ouvrées.')
  await check(page, '40-mere-premier-message')
  await button(page, m.send).click()
  await expect(page.getByText(m.empty)).toBeVisible()
  const text = '<img src=x onerror=alert(1)> {{ 7*7 }}\nUne question sur la nuit.'
  await field(page).fill(text)
  await expect(page.getByText(m.draft)).toBeVisible()
  await button(page, m.send).click()
  await expect(page.getByText(m.sent)).toBeVisible()
  await expect(page.locator('.thread .text')).toContainText('<img src=x onerror=alert(1)> {{ 7*7 }}')
  await expect(field(page)).toHaveValue('')
  await expect(page.locator('.thread img')).toHaveCount(0)

  await button(page, m.edit).click()
  await page.getByLabel(m.editLabel).fill('Une question sur la sieste.')
  await check(page, '41-mere-corriger')
  await button(page, m.editSave).click()
  await expect(page.locator('.thread .text')).toHaveText('Une question sur la sieste.')
  await expect(page.locator('.thread .who')).toContainText(m.edited)
  expect(await page.locator('main').innerText()).not.toMatch(/\bLu\b|\bvu\b/)

  // Lu par la doula entre-temps
  await db.message.updateMany({ where: { motherId: user.id }, data: { readAt: new Date() } })
  await button(page, m.edit).click()
  await page.getByLabel(m.editLabel).fill('Trop tard')
  await button(page, m.editSave).click()
  await expect(page.getByText(m.editLate)).toBeVisible()
  await say(thread, doula.id, 'Regarde https://example.com/sommeil?age=1. À demain !', 1000, false)
  await page.reload({ waitUntil: 'networkidle' })
  const link = page.locator('.thread a')
  await expect(link).toHaveText('https://example.com/sommeil?age=1')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(link).toHaveAttribute('target', '_blank')
  await check(page, '42-mere-conversation')
  await openMenu(page)
  await button(page, fr.program.night).click()
  await expect(page.locator('.shell')).toHaveClass(/light-night/)
  await check(page, '43-mere-nuit')
  expect(alerts).toEqual([])
})

test('coupure pendant l\'envoi : le brouillon reste, et le message n\'arrive qu\'une fois', async ({ page }) => {
  const { client, user } = await pair()
  await enter(page, client, '/espace/messages')
  // Le serveur reçoit le message, mais sa réponse se perd
  let lost = 0
  await page.route('**/api/mother/messages', async (route) => {
    if (route.request().method() !== 'POST' || lost++) return route.fallback()
    await route.fetch()
    await route.abort('connectionreset')
  })
  await page.route('**/api/mother/messages?**', route => lost === 1 ? route.abort() : route.fallback())
  await field(page).fill('Une seule fois')
  await button(page, m.send).click()
  await expect(page.getByText(m.notSent)).toBeVisible()
  await expect(field(page)).toHaveValue('Une seule fois')
  await check(page, '44-mere-pas-parti')
  await button(page, m.send).click()
  await expect(page.getByText(m.sent)).toBeVisible()
  await expect(page.locator('.thread li')).toHaveCount(1)
  expect(await db.message.count({ where: { motherId: user.id } })).toBe(1)

  // Hors ligne, puis la page fermée : le texte attend à la prochaine ouverture
  await page.context().setOffline(true)
  await field(page).fill('Mon brouillon')
  await button(page, m.send).click()
  await expect(page.getByText(m.notSent)).toBeVisible()
  await page.context().setOffline(false)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(field(page)).toHaveValue('Mon brouillon')
  expect(await db.message.count({ where: { motherId: user.id } })).toBe(1)
})

test('session terminée pendant l\'écriture : rien n\'est perdu, et se déconnecter efface le brouillon', async ({ page }) => {
  const { client, user } = await pair()
  await enter(page, client, '/espace/messages')
  await field(page).fill('Écrit avant la fin de la session')
  await page.context().clearCookies()
  await button(page, m.send).click()
  await expect(page.getByText(fr.account.problem.login)).toBeVisible()
  await expect(field(page)).toHaveValue('Écrit avant la fin de la session')
  await check(page, '45-mere-session-finie')
  await client.login(user.email)
  await enter(page, client, '/espace/messages')
  await expect(field(page)).toHaveValue('Écrit avant la fin de la session')
  // Une autre personne sur le même téléphone ne le voit pas
  const other = await pair()
  await enter(page, other.client, '/espace/messages')
  await expect(field(page)).toHaveValue('')
  await page.goto('/espace/compte', { waitUntil: 'networkidle' })
  await openMenu(page)
  await button(page, fr.auth.logout).click()
  await expect(page).toHaveURL(/\/(connexion)?$/)
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('message:')))).toEqual([])
})

test('la doula : la plus longue attente d\'abord, répondre au clavier, réponse type, demander de l\'aide', async ({ page }) => {
  const doula = await loginDoula(), names = ['Claire', 'Inès', 'Camille']
  await rename(doula.user.id, 'Awa')
  const clients = []
  for (const firstName of names) {
    const { id } = await rename((await createUser()).id, firstName)
    clients.push({ id, access: await follow(id, doula.user.id), thread: { motherId: id, doulaId: doula.user.id } })
  }
  const [claire, ines] = clients as [typeof clients[number], typeof clients[number]]
  await say(claire.thread, claire.id, 'Bonjour Awa, comment installer le coin repos ?', 5 * HOUR, false)
  await say(ines.thread, ines.id, 'Je me réveille souvent, tu as une idée ?', 6 * DAY, false)
  await enter(page, doula.client, '/doula')
  // Celle qui attend depuis le plus longtemps passe en premier
  await expect(page.locator('section[aria-labelledby=todo] a[href^="/doula/messages/"]')).toHaveCount(2)
  await expect(page.locator('section[aria-labelledby=todo] a[href^="/doula/messages/"]').first()).toHaveAccessibleName(/Inès/)
  await check(page, '50-doula-accueil-attente')
  await page.goto('/doula/messages', { waitUntil: 'networkidle' })
  await expect(page.locator('main .rows .row')).toHaveText([/Inès/, /Claire/, /Camille/])
  await expect(page.locator('main .rows .teinte-beurre')).toHaveCount(1)
  // Aucun texte dans la liste : quelqu'un peut passer derrière l'écran
  expect(await page.content()).not.toMatch(/coin repos|réveille/)
  await check(page, '51-doula-messages')

  await page.locator('main .rows a').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Je me réveille souvent')).toBeVisible()
  await check(page, '52-doula-conversation')
  await page.getByLabel(d.template).selectOption({ label: 'À voir tout de suite avec un soignant' })
  await button(page, d.insert).focus()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue(/Appelle maintenant les urgences/)
  await expect(field(page)).toBeFocused()
  expect(await db.message.count({ where: { doulaId: doula.user.id, senderId: doula.user.id } })).toBe(0)
  await check(page, '53-doula-reponse-type')
  await field(page).fill('Bonjour Inès, on en parle demain matin.')
  await button(page, m.send).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(m.sent)).toBeVisible()
  await expect(page.locator('.delay')).toHaveCount(0)

  await page.goto(`/doula/messages/${claire.access.id}`, { waitUntil: 'networkidle' })
  await button(page, d.settle).click()
  await expect(page.getByText(d.settled)).toBeVisible()
  await button(page, fr.doula.help.ask).click()
  await expect(page.getByText(fr.doula.help.asked)).toBeVisible()
  await check(page, '54-doula-aide')

  const admin = await loginDoula('ADMIN')
  await enter(page, admin.client, '/admin')
  await expect(page.getByText('Awa').first()).toBeVisible()
  expect(await page.content()).not.toMatch(/coin repos|réveille|demain matin/)
  await check(page, '60-admin-accueil-aide')
  await dropMails(admin.user.email)
})

test('une réponse arrive pendant que la page est ouverte ; la doula absente dit quand elle revient', async ({ page }) => {
  const { client, thread, doula } = await pair()
  await say(thread, thread.motherId, 'Bonsoir', HOUR)
  const today = new Date().toISOString().slice(0, 10)
  await db.availabilityException.create({ data: { doulaId: doula.id, kind: 'BLOCKED', firstDay: new Date(today), lastDay: after(3 * DAY), startMinute: 0, endMinute: 1440 } }).catch(async () => {
    await db.doulaCalendar.create({ data: { doulaId: doula.id, readyAt: new Date() } })
    await db.availabilityException.create({ data: { doulaId: doula.id, kind: 'BLOCKED', firstDay: new Date(today), lastDay: after(3 * DAY), startMinute: 0, endMinute: 1440 } })
  })
  await enter(page, client, '/espace/messages')
  await expect(page.locator('.delay')).toContainText('Awa est absente. Elle revient')
  await check(page, '46-mere-doula-absente')
  await field(page).fill('Pendant que j\'écris')
  await say(thread, doula.id, 'Bonjour Claire !', 0, false)
  await expect(page.getByText('Bonjour Claire !')).toBeVisible({ timeout: 30_000 })
  await expect(field(page)).toHaveValue('Pendant que j\'écris')
  await expect.poll(async () => (await db.message.findFirst({ where: { senderId: doula.id } }))?.readAt).not.toBeNull()
})

shared('changement de doula : une page neuve, puis la mère choisit qui lit les anciens échanges', async ({ page, agenda: _ }) => {
  const { client, user, thread, doula, access } = await pair(), next = await loginDoula(), admin = await createUser('ADMIN')
  await rename(next.user.id, 'Maëlle')
  await say(thread, user.id, 'Confié à Awa seulement', 2 * DAY)
  await say(thread, doula.id, 'Merci de me l\'avoir dit.', DAY)
  await enter(page, client, '/espace/messages')
  await field(page).fill('Awa, tu es là ?')
  // Un lien visio, le temps du changement : sans lui, elle ne reçoit personne. Aussitôt retiré, pour ne pas gêner les tests de réservation
  const link = (meetingUrl: string | null) => db.doulaCalendar.update({ where: { doulaId: next.user.id }, data: { meetingUrl } })
  await link('https://visio.example.com/maelle')
  expect(await reassignClient(db, redis, admin.id, access.id, next.user.id, [])).toBe('done')
  await link(null)
  // La page parlait à Awa : rien ne part chez une autre
  await button(page, m.send).click()
  await expect(page.getByText(m.changed)).toBeVisible()
  await expect(field(page)).toHaveValue('Awa, tu es là ?')
  await field(page).fill('')
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('h1')).toContainText('Maëlle')
  await expect(page.locator('.thread li')).toHaveCount(0)
  await check(page, '47-mere-nouvelle-doula')
  await page.getByRole('link', { name: 'Relire mes messages avec Awa' }).click()
  await expect(page.getByText('Confié à Awa seulement')).toBeVisible()
  await expect(field(page)).toHaveCount(0)
  await page.waitForLoadState('networkidle')
  await check(page, '48-mere-ancien-echange')

  const other = await page.context().browser()!.newContext({ ignoreHTTPSErrors: true, baseURL: BASE })
  const desk = await other.newPage()
  await enter(desk, next.client, `/doula/messages/${access.id}`)
  await expect(desk.getByText(d.empty)).toBeVisible()
  await expect(desk.getByRole('link', { name: d.old })).toHaveCount(0)
  await page.goto('/espace/messages', { waitUntil: 'networkidle' })
  await button(page, 'Laisser Maëlle les lire').click()
  await expect(page.getByText('C’est fait. Maëlle peut maintenant les lire.')).toBeVisible()
  await check(page, '49-mere-partage')
  await desk.reload({ waitUntil: 'networkidle' })
  await desk.getByRole('link', { name: d.old }).click()
  await expect(desk.getByText('Confié à Awa seulement')).toBeVisible()
  await desk.waitForLoadState('networkidle')
  await check(desk, '55-doula-echanges-d-avant')
  // L'accord retiré vide aussi l'écran déjà ouvert
  await button(page, m.share.take).click()
  await expect(page.getByText('C’est fait. Maëlle ne peut plus les lire.')).toBeVisible()
  await expect(desk.getByText('Confié à Awa seulement')).toBeHidden({ timeout: 30_000 })
  await expect(desk.getByText(d.oldClosed)).toBeVisible()
  await other.close()
  await Promise.all([dropMails(user.email), dropMails(next.user.email), dropMails(doula.email)])
})
