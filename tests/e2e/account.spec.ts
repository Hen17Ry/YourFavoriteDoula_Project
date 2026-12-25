import { mkdir, readFile } from 'node:fs/promises'
import type { BrowserContext, Page } from '@playwright/test'
import { expect, test as base } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { db } from '../db/factories'
import { createFullAccount } from '../db/full-account'
import { age, Client, forgetLastTotp, forgetPace, loginDoula, loginMother, newIp, readMail, totpNow, unknownEmail } from './client'
import { checkScreen } from './screen'

const captures = 'design/captures/compte'
// eslint-disable-next-line no-empty-pattern
const test = base.extend({ extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': newIp() }) })
// Le navigateur est à Paris, le compte de certains tests ailleurs.
test.use({ timezoneId: 'Europe/Paris' })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const t = fr.account
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const status = (page: Page, text: string) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()
const token = async (context: BrowserContext) => (await context.cookies()).find(cookie => cookie.name === '__Host-session')!.value

async function open(page: Page, client: Client, path = '/espace/compte') {
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, domain: '127.0.0.1', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(path, { waitUntil: 'networkidle' })
}

test('une mère règle ses informations', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/40[0-9]/.test(message.text()) && errors.push(message.text()))
  const { client, user } = await loginMother()
  await db.user.update({ where: { id: user.id }, data: { timezone: 'Africa/Porto-Novo' } })
  await open(page, client, '/espace')
  await page.getByRole('link', { name: fr.space.account }).click()
  await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([t.profile.title, t.journey.title, t.security.title, t.data.title])
  await page.waitForLoadState('networkidle')
  await check(page, '01-compte')
  for (const link of await page.getByRole('link').all()) expect(['/espace', '/espace/compte', '/signes-alerte']).toContain(await link.getAttribute('href'))

  await page.getByRole('button', { name: t.edit }).first().click()
  await page.getByLabel(t.profile.firstName).fill('')
  await button(page, t.save).click()
  await expect(page.getByRole('alert').filter({ hasText: t.profile.firstNameError })).toBeVisible()
  await expect(page.getByLabel(t.profile.firstName)).toBeFocused()
  await page.getByLabel(t.profile.firstName).fill('Nina')
  await page.getByLabel(t.profile.country).selectOption('BJ')
  await expect(page.getByLabel(t.profile.timezone)).toHaveValue('Africa/Porto-Novo')
  await page.getByRole('button', { name: /Utiliser celui de cet appareil/ }).click()
  await check(page, '02-informations')
  const zone = await page.getByLabel(t.profile.timezone).inputValue()
  await button(page, t.save).click()
  await status(page, t.saved)
  expect(await db.user.findUnique({ where: { id: user.id } })).toMatchObject({ firstName: 'Nina', country: 'BJ', timezone: zone })

  expect(errors).toEqual([])
})

test('dates : explication, accord, enregistrement, puis retrait', async ({ page }) => {
  const { client, user } = await loginMother()
  await open(page, client)
  // L'explication et l'accord d'abord, la case vide, le champ ensuite
  await button(page, t.journey.add).click()
  await expect(page.getByText(t.journey.why)).toBeVisible()
  const box = page.getByLabel(t.journey.consent)
  await expect(box).not.toBeChecked()
  await expect(page.getByLabel(t.journey.dueDate)).toBeHidden()
  await check(page, '03-dates-accord')
  await button(page, t.save).click()
  await expect(page.getByRole('alert').filter({ hasText: t.journey.consentError })).toBeVisible()
  await box.check()
  await page.getByLabel(t.journey.dueDate).fill('1990-01-01')
  await button(page, t.save).click()
  await expect(page.getByRole('alert').filter({ hasText: t.journey.dateError })).toBeVisible()
  const day = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10)
  await page.getByLabel(t.journey.dueDate).fill(day)
  await check(page, '04-dates-saisie')
  await button(page, t.save).click()
  await status(page, t.saved)
  await expect(page.getByText(t.journey.birthDate)).toBeVisible()
  await check(page, '05-dates-enregistrees')
  expect(await page.content()).not.toMatch(/félicitation|bravo/i)

  await page.getByRole('button', { name: `${t.journey.withdraw} : ${t.journey.agreement}` }).click()
  await expect(page.getByText(t.journey.withdrawText)).toBeVisible()
  await check(page, '06-accord-retrait')
  await button(page, t.journey.withdrawSubmit).click()
  await status(page, t.journey.withdrawn)
  await expect(page.getByText(t.journey.none)).toBeVisible()
  expect(await db.journey.findUnique({ where: { userId: user.id } })).toMatchObject({ dueDate: null })
})

test('rien de saisi n\'est perdu : connexion coupée, session terminée, départ de la page', async ({ page, context }) => {
  const { client, user } = await loginMother()
  await open(page, client)
  await page.getByRole('button', { name: t.edit }).first().click()
  const name = page.getByLabel(t.profile.firstName)
  await name.fill('Inès')
  await context.setOffline(true)
  await button(page, t.save).click()
  await expect(page.getByText(t.problem.unavailable)).toBeVisible()
  await expect(name).toHaveValue('Inès')
  await check(page, '07-connexion-perdue')
  await context.setOffline(false)

  await context.clearCookies()
  await button(page, t.save).click()
  await expect(page.getByText(t.problem.login)).toBeVisible()
  await expect(page.getByRole('link', { name: t.problem.loginLink })).toHaveAttribute('target', '_blank')
  await expect(name).toHaveValue('Inès')
  await check(page, '08-session-terminee')
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('link', { name: fr.space.home }).click()
  await expect(name).toHaveValue('Inès')

  const again = new Client()
  await forgetPace(user.email)
  await again.login(user.email)
  await context.addCookies([{ name: '__Host-session', value: again.session!, domain: '127.0.0.1', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }])
  await button(page, t.save).click()
  await status(page, t.saved)
  expect(await db.user.findUnique({ where: { id: user.id } })).toMatchObject({ firstName: 'Inès' })

  await page.route('**/api/account/marketing', route => route.fulfill({ status: 429, json: { data: { code: 'too-many', retryAfter: 240 } } }))
  const box = page.getByLabel(t.data.marketing)
  await expect(box).not.toBeChecked()
  await box.click()
  await expect(page.getByText('dans 4 minutes')).toBeVisible()
  await expect(box).not.toBeChecked()
  await page.unroute('**/api/account/marketing')
  await box.click()
  await status(page, t.data.marketingOn)
  await expect(box).toBeChecked()
})

test('fermer un appareil, puis activer une application après vérification', async ({ page, context }) => {
  const { client, user } = await loginMother()
  const other = new Client()
  await forgetPace(user.email)
  await other.login(user.email)
  await open(page, client)

  // Un appareil précis
  await page.getByRole('button', { name: `${t.security.see} : ${t.security.devices}` }).click()
  await expect(page.getByText(t.security.current)).toBeVisible()
  await check(page, '09-appareils')
  await page.getByRole('button', { name: /^Déconnecter : / }).click()
  await status(page, t.security.closed)
  expect((await other.send('GET', '/api/account')).status).toBe(401)

  // La dernière connexion est ancienne : un code d'abord, puis l'activation continue seule
  await age(await token(context))
  await page.getByRole('button', { name: `${t.security.enable} : ${t.security.factor}` }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: t.check.title })).toBeVisible()
  await expect(dialog.getByLabel(fr.auth.code.label)).toBeFocused()
  const mail = (await readMail(user.email, 60, fr.mail.identity.subject))!
  await dialog.getByLabel(fr.auth.code.label).fill('000000')
  await page.keyboard.press('Enter')
  await expect(dialog.getByText(t.check.wrong)).toBeVisible()
  await check(page, '10-verification')
  await dialog.getByLabel(fr.auth.code.label).fill(mail.code)
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.locator('.secret')).toHaveText(/\w{4} \w{4}/)
  const secret = (await page.locator('.secret').innerText()).replaceAll(' ', '')
  await check(page, '11-activation')
  await page.getByLabel(fr.auth.activate.label).fill(totpNow(secret))
  await button(page, fr.auth.activate.submit).click()
  await expect(page.locator('.codes li')).toHaveCount(10)
  await check(page, '12-codes-de-secours')
  await button(page, fr.auth.recovery.submit).click()
  await status(page, t.security.enabled)
  await expect(page.getByText('Il te reste 10 codes de secours.')).toBeVisible()
})

test('désactiver son application demande un code', async ({ page }) => {
  const { client, user } = await loginMother()
  const { secret } = (await client.send('POST', '/api/mfa/setup', {})).data as { secret: string }
  await client.send('POST', '/api/mfa/activate', { code: totpNow(secret) })
  await forgetLastTotp(user.id)
  await open(page, client)
  await page.getByRole('button', { name: `${t.security.disable} : ${t.security.factor}` }).click()
  const factor = page.getByLabel(fr.auth.verify.label)
  await factor.fill('000000')
  await button(page, t.security.disableSubmit).click()
  await expect(page.getByText(fr.auth.verify.wrong)).toBeVisible()
  await check(page, '13-desactivation')
  await factor.fill(totpNow(secret))
  await button(page, t.security.disableSubmit).click()
  await status(page, t.security.disabled)
})

test('changer d\'adresse, de la demande à la confirmation', async ({ page, context }) => {
  const { client, user } = await loginMother()
  await open(page, client)
  const email = unknownEmail()
  await page.getByRole('button', { name: `${t.security.change} : ${t.security.email}` }).click()
  const field = page.getByLabel(t.security.newEmail)
  await field.fill(user.email)
  await button(page, t.security.emailSubmit).click()
  await expect(page.getByText(t.security.emailSame)).toBeVisible()
  await field.fill(email)
  await check(page, '14-nouvelle-adresse')
  await button(page, t.security.emailSubmit).click()
  await status(page, t.security.emailSent)
  const change = (await readMail(email, 60, fr.mail.emailChange.subject))!
  await page.goto(change.link.replace('http://127.0.0.1:3100', ''), { waitUntil: 'networkidle' })
  await expect(page).toHaveURL('/nouvelle-adresse')
  await check(page, '15-confirmer-adresse')
  await button(page, t.newEmail.submit).click()
  await expect(page.getByRole('heading', { name: t.newEmail.done })).toBeVisible()
  await check(page, '16-adresse-changee')
  await button(page, t.newEmail.doneAction).click()
  await expect(page.getByText(email)).toBeVisible()

  await page.goto(change.link.replace('http://127.0.0.1:3100', ''), { waitUntil: 'networkidle' })
  await button(page, t.newEmail.submit).click()
  await expect(page.getByRole('heading', { name: t.newEmail.expired })).toBeVisible()
  await context.clearCookies()
  await page.goto(change.link.replace('http://127.0.0.1:3100', ''), { waitUntil: 'networkidle' })
  await button(page, t.newEmail.submit).click()
  await expect(page.getByRole('heading', { name: t.newEmail.login })).toBeVisible()
  await check(page, '17-connexion-d-abord')
})

test('télécharger ses données, puis supprimer son compte', async ({ page, context }) => {
  const { mother, order } = await createFullAccount()
  const client = new Client()
  await client.login(mother.email)
  await open(page, client)
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, t.data.exportAction).click()])
  expect(download.suggestedFilename()).toMatch(/^mes-donnees-\d{4}-\d\d-\d\d\.json$/)
  const text = await readFile(await download.path(), 'utf8')
  expect(JSON.parse(text)).toMatchObject({ informations: { email: mother.email } })
  expect(text).toContain('\n  "informations"')
  await status(page, t.data.exported)

  await page.getByRole('button', { name: `${t.data.deleteAction} : ${t.data.delete}` }).click()
  await expect(page.getByText(t.data.keptText)).toBeVisible()
  await button(page, t.data.deleteSubmit).click()
  await expect(page.getByText(t.data.wordError)).toBeVisible()
  await check(page, '18-suppression')
  await page.getByLabel(t.data.word).fill('Supprimer')

  // Renoncer à la vérification n'efface ni le compte, ni ce qui est écrit
  await age(await token(context))
  await button(page, t.data.deleteSubmit).click()
  await expect(page.getByRole('dialog').getByLabel(fr.auth.code.label)).toBeVisible()
  await readMail(mother.email, 60, fr.mail.identity.subject)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByLabel(t.data.word)).toHaveValue('Supprimer')
  expect(await db.user.count({ where: { id: mother.id } })).toBe(1)

  await button(page, t.data.deleteSubmit).click()
  // Le premier code, lu plus haut, est annulé par celui-ci.
  await page.getByRole('dialog').getByLabel(fr.auth.code.label).fill((await readMail(mother.email, 60, fr.mail.identity.subject))!.code)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: t.data.gone })).toBeVisible()
  await check(page, '19-compte-supprime')
  expect(await db.user.count({ where: { id: mother.id } })).toBe(0)
  expect(await db.order.findUnique({ where: { id: order.id } })).toMatchObject({ userId: null })
  await page.goto('/espace/compte')
  await expect(page).toHaveURL('/connexion?retour=/espace/compte')
})

test('la doula ne voit que ses informations et sa sécurité', async ({ page }) => {
  const { client } = await loginDoula()
  await open(page, client, '/doula/compte')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([t.profile.title, t.security.title])
  await expect(page.getByText(t.security.required)).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(t.security.disable) })).toHaveCount(0)
  await check(page, '20-compte-doula')
  expect((await page.goto('/espace/compte'))!.status()).toBe(404)
  await expect(page.getByText(t.journey.title)).toHaveCount(0)
})

test('tout le compte se règle au clavier', async ({ page }) => {
  const { client, user } = await loginMother()
  await open(page, client)
  const reach = async (name: string | RegExp) => {
    const target = page.getByRole('button', { name }).first()
    for (let i = 0; i < 30; i++) {
      if (await target.evaluate(e => e === document.activeElement)) return
      await page.keyboard.press('Tab')
    }
    throw new Error(`Inaccessible au clavier : ${name}`)
  }
  await reach(t.edit)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByLabel(t.profile.firstName)).toBeFocused()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('Julie')
  await page.keyboard.press('Enter')
  await status(page, t.saved)
  await expect(page.getByRole('button', { name: t.edit }).first()).toBeFocused()
  expect(await db.user.findUnique({ where: { id: user.id } })).toMatchObject({ firstName: 'Julie' })
  await reach(new RegExp(t.data.delete))
})
