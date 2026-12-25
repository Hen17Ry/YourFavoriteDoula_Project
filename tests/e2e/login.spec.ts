import { mkdir } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test as base } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { createUser } from '../db/factories'
import { Client, forgetLastTotp, newIp, readMail, totpNow, unknownEmail, wrongCode } from './client'

const captures = 'design/captures/connexion'
// Une adresse IP par test, comme derrière le proxy : les limites de l'un ne gênent pas l'autre.
// eslint-disable-next-line no-empty-pattern
const test = base.extend({ extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': newIp() }) })

test.beforeAll(() => mkdir(captures, { recursive: true }))

const t = fr.auth
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible()

/** Capture, contraste, zones tactiles et largeur, pour chaque état. */
async function check(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${captures}/${name}-${page.viewportSize()!.width}.png`, fullPage: true })
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect(violations.map(v => `${v.id} : ${v.nodes.map(n => n.target.join(' ')).join(', ')}`), name).toEqual([])
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('a, button, input, summary')]
    .filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 44).map(e => e.outerHTML.slice(0, 120)))
  expect(small, name).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0)
}

async function askCode(page: Page, email: string) {
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  await page.getByLabel(t.email.label).fill(email)
  await button(page, t.email.submit).click()
  await title(page, t.code.title)
}

test('une mère se connecte avec le code, au clavier, puis se déconnecte', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/40[01]/.test(message.text()) && errors.push(message.text()))
  const user = await createUser()

  await page.goto('/espace', { waitUntil: 'networkidle' })
  await expect(page).toHaveURL('/connexion?retour=/espace')
  await check(page, '01-connexion')
  await page.getByLabel(t.email.label).fill('claire')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Il manque quelque chose')
  await expect(page.getByLabel(t.email.label)).toBeFocused()
  await check(page, '02-connexion-erreur')
  await page.getByLabel(t.email.label).fill(user.email.toUpperCase())
  await page.keyboard.press('Enter')
  await title(page, t.code.title)
  expect(page.url()).not.toContain('example')

  const code = page.getByLabel(t.code.label)
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code')
  await expect(code).toHaveAttribute('inputmode', 'numeric')
  await expect(page.locator('input')).toHaveCount(1)
  const mail = (await readMail(user.email))!
  await code.fill('123')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText(t.code.incomplete)
  await code.fill(wrongCode(mail.code))
  await check(page, '03-code')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alert')).toContainText(t.code.wrong)
  await expect(code).toBeFocused()
  await check(page, '04-code-faux')

  // Collé comme dans l'e-mail, avec son espace
  await code.evaluate((input: HTMLInputElement, text) => {
    input.value = text
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
  }, `${mail.code.slice(0, 3)} ${mail.code.slice(3)}`)
  await expect(code).toHaveValue(mail.code)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/espace')
  await title(page, 'Bonjour Test')
  await check(page, '10-espace-mere')

  const session = (await context.cookies()).find(cookie => cookie.name === '__Host-session')!
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' })
  // Rien de personnel lisible par un script. Nuxt y garde seulement les positions de défilement.
  const readable = await page.evaluate(() => JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }]))
  for (const value of [user.email, mail.code, mail.token, session.value]) expect(readable.toLowerCase()).not.toContain(value.toLowerCase())
  expect(readable).toMatch(/^\["",\{\}/)
  await page.goto('/connexion')
  await expect(page).toHaveURL('/espace')
  await page.waitForLoadState('networkidle')
  await button(page, t.logout).click()
  await expect(page).toHaveURL('/connexion')
  await page.goBack()
  await expect(page.getByText('Bonjour Test')).toBeHidden()
  await page.goto('/espace')
  await expect(page).toHaveURL('/connexion?retour=/espace')
  expect(errors).toEqual([])
})

test('le lien marche sur un autre appareil, sans laisser le jeton dans l\'adresse', async ({ page, browser }) => {
  const user = await createUser()
  await askCode(page, user.email)
  const mail = (await readMail(user.email))!

  const context = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': newIp() }, viewport: page.viewportSize() })
  const phone = await context.newPage()
  const seen: string[] = []
  phone.on('request', request => seen.push(request.url(), JSON.stringify(request.headers()), request.url().endsWith('/api/auth/link') ? '' : request.postData() ?? ''))
  await phone.goto(mail.link.replace('http://127.0.0.1:3100', ''), { waitUntil: 'networkidle' })
  await title(phone, t.link.title)
  await expect(phone).toHaveURL('/connexion/lien')
  await check(phone, '05-lien')
  expect((await context.cookies()).some(cookie => cookie.name === '__Host-session')).toBe(false)
  await button(phone, t.link.submit).click()
  await expect(phone).toHaveURL('/espace')
  expect(seen.join('\n')).not.toContain(mail.token)
  await context.close()

  // Le premier navigateur a perdu sa demande : la connexion l'a annulée.
  await page.getByLabel(t.code.label).fill(mail.code)
  await button(page, t.code.submit).click()
  await expect(page.getByRole('alert')).toContainText(t.code.wrong)
  await page.goto(mail.link.replace('http://127.0.0.1:3100', ''), { waitUntil: 'networkidle' })
  await button(page, t.link.submit).click()
  await title(page, t.expired.title)
  await check(page, '06-lien-expire')
  await page.goto('/connexion/lien', { waitUntil: 'networkidle' })
  await title(page, t.missing.title)
  await check(page, '07-lien-a-rouvrir')
})

test('trop de codes faux, trop de demandes, service en panne : chaque état a sa phrase', async ({ page }) => {
  await askCode(page, unknownEmail())
  for (let i = 0; i < 5; i++) {
    await expect(page.getByLabel(t.code.label)).toHaveValue('')
    await page.getByLabel(t.code.label).fill('000000')
    await Promise.all([page.waitForResponse('**/api/auth/code'), button(page, t.code.submit).click()])
  }
  await title(page, t.blocked.title)
  await check(page, '08-code-bloque')
  await button(page, t.blocked.action).click()
  await title(page, t.email.title)

  await page.route('**/api/auth/start', route => route.fulfill({ status: 503, json: {} }))
  await page.getByLabel(t.email.label).fill('claire@example.com')
  await button(page, t.email.submit).click()
  await expect(page.getByText(t.unavailable)).toBeVisible()
  await expect(page.getByLabel(t.email.label)).toHaveValue('claire@example.com')
  await check(page, '09-service-indisponible')
  await page.route('**/api/auth/start', route => route.fulfill({ status: 429, json: { data: { code: 'too-many', retryAfter: 240 } } }))
  await button(page, t.email.submit).click()
  await title(page, t.tooMany.title)
  await expect(page.getByText('dans 4 minutes')).toBeVisible()
  await check(page, '09-trop-d-essais')
})

test('une doula active son application, garde ses codes, puis revient avec', async ({ page, context }) => {
  const user = await createUser('DOULA')
  await askCode(page, user.email)
  await page.getByLabel(t.code.label).fill((await readMail(user.email))!.code)
  await button(page, t.code.submit).click()
  await title(page, t.activate.title)
  await page.goto('/doula')
  await expect(page).toHaveURL('/connexion/activation')
  await expect(page.getByAltText(t.activate.qr)).toBeVisible()
  await page.getByText(t.activate.manual).click()
  const secret = (await page.locator('.secret').innerText()).replaceAll(' ', '')
  await check(page, '11-activation')
  await page.getByLabel(t.activate.label).fill('000000')
  await button(page, t.activate.submit).click()
  await expect(page.getByRole('alert')).toContainText(t.activate.wrong)
  await page.getByLabel(t.activate.label).fill(totpNow(secret))
  await button(page, t.activate.submit).click()
  await title(page, t.recovery.title)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const codes = await page.locator('.codes li').allInnerTexts()
  expect(codes).toHaveLength(10)
  await check(page, '12-codes-de-secours')
  await button(page, t.recovery.submit).click()
  await expect(page).toHaveURL('/doula')
  await title(page, 'Bonjour Test')
  await check(page, '15-accueil-doula')
  // Montrés une seule fois
  await page.goto('/connexion/activation')
  await expect(page).toHaveURL('/doula')

  await context.clearCookies()
  await new Client().start(user.email)
  await page.goto(((await readMail(user.email))!).link.replace('http://127.0.0.1:3100', ''), { waitUntil: 'networkidle' })
  await button(page, t.link.submit).click()
  await title(page, t.verify.title)
  await page.waitForLoadState('networkidle')
  await check(page, '13-verification')
  await page.getByLabel(t.verify.label).fill('000000')
  await button(page, t.verify.submit).click()
  await expect(page.getByRole('alert')).toContainText(t.verify.wrong)
  await button(page, t.verify.useRecovery).click()
  await title(page, t.verify.recoveryTitle)
  await check(page, '14-code-de-secours')
  await page.getByLabel(t.verify.recoveryLabel).fill(codes[0]!)
  await button(page, t.verify.submit).click()
  await expect(page).toHaveURL('/doula')

  await context.clearCookies()
  await forgetLastTotp(user.id)
  await askCode(page, user.email)
  await page.getByLabel(t.code.label).fill((await readMail(user.email))!.code)
  await button(page, t.code.submit).click()
  await title(page, t.verify.title)
  await page.waitForLoadState('networkidle')
  await page.getByLabel(t.verify.label).fill(totpNow(secret))
  await button(page, t.verify.submit).click()
  await expect(page).toHaveURL('/doula')
})

test('la connexion ne charge ni 3D ni animation, et reste légère', async ({ page }) => {
  let bytes = 0
  const files: string[] = []
  page.on('response', async (response) => {
    files.push(response.url())
    bytes += (await response.body().catch(() => Buffer.alloc(0))).length
  })
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  expect(files.filter(file => /three|gsap|lenis|facade|dev\/design/.test(file))).toEqual([])
  expect(bytes / 1024).toBeLessThan(500)
})
