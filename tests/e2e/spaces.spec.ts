import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import fr from '../texts'
import { createDoneCall, createUser, db } from '../db/factories'
import { BASE, dropMails, loginDoula, readMail, unknownEmail, wrongCode } from './client'
import { checkScreen, openMenu } from './screen'
import { expect, test } from './test'

/** Les nouveautés de l'étape 12B, dans la page : compte gratuit, « Pour commencer », recherche, e-mails, suite d'un appel. */
const captures = 'design/captures/espaces'
test.use({ timezoneId: 'Europe/Paris' })
test.describe.configure({ timeout: 90_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const session = (value: string) => ({ name: '__Host-session', value, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' as const })
const s = fr.auth.signup

test('créer son compte : erreurs, code faux, code collé d\'un coup, puis l\'espace gratuit', async ({ page }) => {
  const email = unknownEmail()
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  await page.locator('main a[href="/inscription"]').first().click()
  await expect(page.getByRole('heading', { level: 1, name: s.title })).toBeVisible()
  await button(page, s.submit).click()
  for (const text of [s.firstNameError, s.termsError]) await expect(page.getByText(text)).toBeVisible()
  await expect(page.getByLabel(s.firstName)).toBeFocused()
  await check(page, '01-inscription-erreurs')
  await page.getByLabel(s.firstName).fill('Nadia')
  await page.getByLabel(fr.auth.email.label).fill(email)
  await page.locator('input[name=terms]').check()
  await button(page, s.submit).click()
  await expect(page).toHaveURL(/\/connexion\/code$/)
  const { code } = (await readMail(email, 60, mails.signup.fresh.subject))!
  const field = page.locator('main input').first()
  await expect(field).toHaveAttribute('autocomplete', 'one-time-code')
  await field.fill(wrongCode(code))
  await page.keyboard.press('Enter')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await check(page, '02-code-faux')
  // Collé avec une espace au milieu, comme depuis certains téléphones
  await field.fill(`${code.slice(0, 3)} ${code.slice(3)}`)
  await expect(field).toHaveValue(code)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/espace$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Nadia')

  // Rien de payant, et une seule grande action : l'appel
  await expect(page.locator('main a[href="/reserver"]').first()).toBeVisible()
  await expect(page.locator('main .btn:not(.line)')).toHaveCount(1)
  await check(page, '03-espace-gratuit')
  const opened = await page.request.get('/api/mother/program')
  expect(JSON.stringify(await opened.json().catch(() => ({})))).not.toMatch(/"isOpen":true|playUrl/)

  // « Pour commencer » se coche par ce qui existe, et ne revient pas une fois masquée
  const start = page.locator('section[aria-labelledby=commencer]')
  await expect(start.locator('li.done')).toHaveText(new RegExp(fr.guide.steps.account))
  await button(page, fr.guide.hide).click()
  await expect(start).toHaveCount(0)
  await page.reload({ waitUntil: 'networkidle' })
  await expect(start).toHaveCount(0)

  // « Comment ça marche », trouvé dans le menu
  await openMenu(page)
  await page.locator('.rail a[href="/espace/aide"], .sheet a[href="/espace/aide"]').first().click()
  await expect(page.getByRole('heading', { level: 1, name: fr.space.help })).toBeVisible()
  for (const image of await page.locator('main img').all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth)).toBeGreaterThan(0)
  }
  await dropMails(email)
})

test('créer un compte avec une adresse déjà connue : le même écran, et l\'e-mail propose d\'entrer', async ({ page }) => {
  const { email } = await createUser()
  await page.goto('/inscription', { waitUntil: 'networkidle' })
  await page.getByLabel(s.firstName).fill('Inconnue')
  await page.getByLabel(fr.auth.email.label).fill(email)
  await page.locator('input[name=terms]').check()
  await button(page, s.submit).click()
  await expect(page).toHaveURL(/\/connexion\/code$/)
  expect(await page.locator('main').innerText()).not.toMatch(/déjà/i)
  const mail = (await readMail(email, 60, mails.signup.known.subject))!
  expect(mail.text).not.toContain('Inconnue')
  await page.locator('main input').first().fill(mail.code)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/espace$/)
  await dropMails(email)
})

test('la doula, après un appel : « pas adapté », puis elle change d\'avis', async ({ page }) => {
  const { client, user } = await loginDoula(), c = fr.doula.calls
  const call = await createDoneCall(user.id)
  await page.context().addCookies([session(client.session!)])
  await page.goto('/doula', { waitUntil: 'networkidle' })
  // La suite à donner est sur l'accueil
  await page.locator('section[aria-labelledby=todo] a[href^="/doula/agenda/appels"]').first().click()
  await expect(page).toHaveURL(/\/doula\/agenda\/appels/)
  await page.waitForLoadState('networkidle')
  // Cet appel est déjà ouvert : un seul geste
  await expect(button(page, c.unsuitable)).toBeVisible()
  await check(page, '10-apres-un-appel')
  await button(page, c.unsuitable).click()
  // Le modèle de l'équipe est déjà écrit. Un lien est refusé, sans rien envoyer
  const letter = page.getByLabel(c.message), model = await letter.inputValue()
  expect(model.length).toBeGreaterThan(50)
  await expect(page.getByText(c.reasonHelp)).toBeVisible()
  await letter.fill('Voyez exemple.com')
  await button(page, c.unsuitableSubmit).click()
  await expect(page.getByText(c.messageError)).toBeVisible()
  await expect(letter).toBeFocused()
  await letter.fill(model)
  await page.getByLabel(c.reason).fill('Cherche une aide à domicile.')
  await page.getByLabel(c.lead).selectOption(c.leads.ARTICLES)
  await check(page, '10b-ecrire-apres-un-appel')
  await button(page, c.unsuitableSubmit).click()
  await expect(page.getByRole('status').filter({ hasText: c.marked })).toBeVisible()
  await expect(page.getByText(c.unsuitableDone, { exact: true })).toBeVisible()
  expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: call.id } })).notSuitableAt).not.toBeNull()
  await check(page, '11-pas-adapte')
  await page.getByRole('button', { name: new RegExp(`^${c.see} : `) }).click()
  await expect(page.getByText(c.unsuitableText.replace('{name}', call.firstName))).toBeVisible()
  await expect(page.getByText(c.followUp.pending)).toBeVisible()
  await expect(page.getByText('Cherche une aide à domicile.')).toBeVisible()
  expect(await db.callNotice.count({ where: { callId: call.id, kind: 'FOLLOW_UP', cancelledAt: null } })).toBe(1)
  await button(page, c.unsuitableUndo).click()
  await expect(page.getByText(c.unsuitableDone, { exact: true })).toHaveCount(0)
  expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: call.id } })).notSuitableAt).toBeNull()
  expect(await db.callNotice.count({ where: { callId: call.id, kind: 'FOLLOW_UP', cancelledAt: null } })).toBe(0)
})

test('l\'administration : chercher sans rien laisser dans l\'adresse, changer un e-mail, lire l\'état du service', async ({ page }) => {
  const { client } = await loginDoula('ADMIN'), t = fr.admin
  const name = `Nola${randomUUID().replace(/[^a-f]/g, '').slice(0, 6)}`
  const mother = await createUser()
  await db.user.update({ where: { id: mother.id }, data: { firstName: name } })
  await page.context().addCookies([session(client.session!)])
  await page.goto('/admin/recherche', { waitUntil: 'networkidle' })
  await page.getByLabel(t.search.label).fill(name)
  const asked = page.waitForRequest('**/api/admin/search')
  await page.keyboard.press('Enter')
  expect((await asked).url()).not.toContain(name)
  await expect(page.locator('main .rows')).toContainText(name)
  expect(page.url()).toMatch(/\/admin\/recherche$/)
  // Un e-mail se trouve en entier seulement
  await page.getByLabel(t.search.label).fill(mother.email.slice(0, 12))
  await page.keyboard.press('Enter')
  await expect(page.getByText(`Rien pour « ${mother.email.slice(0, 12)} »`)).toBeVisible()
  await check(page, '20-recherche-vide')

  await page.goto('/admin/emails?sujet=accessEnded', { waitUntil: 'networkidle' })
  const { question } = mails.accessEnded, line = page.locator('.moments').locator('div, li').filter({ hasText: question }).last()
  await expect(line).toBeVisible()
  await page.locator('.moments').getByRole('button', { name: new RegExp(`^${fr.account.edit}`) }).last().click()
  const field = page.locator('.moments textarea')
  await field.fill('Écrivez-nous sur https://autre.example')
  await button(page, fr.account.save).click()
  await expect(page.getByText(t.mails.problems.link)).toBeVisible()
  await check(page, '21-email-refuse')
  await field.fill('Une question ? Écrivez-nous, nous vous répondrons.')
  await button(page, fr.account.save).click()
  await expect(page.locator('.moments')).toContainText('nous vous répondrons')
  await expect(page.locator('.moments').getByText(t.mails.changed).filter({ visible: true })).toHaveCount(1)
  await page.locator('.moments').getByRole('button', { name: new RegExp(`^${fr.account.edit}`) }).last().click()
  await button(page, t.mails.restore).click()
  await expect(page.locator('.moments')).toContainText(question)
  expect(await db.mailText.count({ where: { key: { startsWith: 'accessEnded' } } })).toBe(0)

  await page.goto('/admin/emails?sujet=sending', { waitUntil: 'networkidle' })
  await expect(page.getByText(t.mails.usageNone)).toBeVisible()
  await check(page, '21b-email-envois')

  // Rien n'est annoncé qui ne soit pas mesuré
  await page.goto('/admin/service', { waitUntil: 'networkidle' })
  await expect(page.getByText(t.service.later, { exact: true }).first()).toBeVisible()
  await check(page, '22-service')
})
