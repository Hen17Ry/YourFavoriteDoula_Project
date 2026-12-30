import { mkdir } from 'node:fs/promises'
import type { Locator, Page } from '@playwright/test'
import fr from '../texts'
import { createUser } from '../db/factories'
import { Client, finishSetup, forgetLastTotp, forgetPace, loginDoula, readMail, totpNow, unknownEmail, wrongCode } from './client'
import { checkScreen, openMenu } from './screen'
import { expect, startTunnel, test } from './test'

const captures = 'design/captures/connexion'

test.beforeAll(() => mkdir(captures, { recursive: true }))

const t = fr.auth
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible()

async function askCode(page: Page, email: string) {
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  await page.getByLabel(t.email.label).fill(email)
  await button(page, t.email.submit).click()
  await title(page, t.code.title)
}

/** Un code refusé (400) et une session absente (401) sont attendus. Toute autre erreur compte. */
function watchErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/40[01]/.test(message.text()) && errors.push(message.text()))
  return errors
}

test('une mère se connecte avec le code, au clavier', async ({ page }) => {
  const errors = watchErrors(page), user = await createUser()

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
  expect(errors).toEqual([])
})

test('connectée : rien de personnel n\'est lisible par un script, et se déconnecter ferme tout', async ({ page, context }) => {
  const errors = watchErrors(page), user = await createUser()
  await askCode(page, user.email)
  const mail = (await readMail(user.email))!
  await page.getByLabel(t.code.label).fill(mail.code)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/espace')
  await title(page, 'Bonjour Test')
  await page.waitForLoadState('networkidle')

  const session = (await context.cookies()).find(cookie => cookie.name === '__Host-session')!
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' })
  // Rien de personnel lisible par un script. Nuxt y garde seulement les positions de défilement.
  const readable = await page.evaluate(() => JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }]))
  for (const value of [user.email, mail.code, mail.token, session.value]) expect(readable.toLowerCase()).not.toContain(value.toLowerCase())
  // Sur iPhone, l'aide à l'installation retient seulement qu'elle a été montrée
  expect(readable).toMatch(/^\["",\{("accueil-explique":"1")?\}/)
  await page.goto('/connexion')
  await expect(page).toHaveURL('/espace')
  await page.waitForLoadState('networkidle')
  await openMenu(page)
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

  const tunnel = await startTunnel()
  const context = await browser.newContext({ proxy: tunnel.proxy, viewport: page.viewportSize() })
  const phone = await context.newPage()
  const seen: string[] = []
  phone.on('request', request => seen.push(request.url(), JSON.stringify(request.headers()), request.url().endsWith('/api/auth/link') ? '' : request.postData() ?? ''))
  await phone.goto(mail.link, { waitUntil: 'networkidle' })
  await title(phone, t.link.title)
  await expect(phone).toHaveURL('/connexion/lien')
  await check(phone, '05-lien')
  expect((await context.cookies()).some(cookie => cookie.name === '__Host-session')).toBe(false)
  await button(phone, t.link.submit).click()
  await expect(phone).toHaveURL('/espace')
  expect(seen.join('\n')).not.toContain(mail.token)
  await context.close()
  tunnel.stop()

  // Le premier navigateur a perdu sa demande : la connexion l'a annulée.
  await page.getByLabel(t.code.label).fill(mail.code)
  await button(page, t.code.submit).click()
  await expect(page.getByRole('alert')).toContainText(t.code.wrong)
  await page.goto(mail.link, { waitUntil: 'networkidle' })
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

test('une doula active son application et garde ses codes', async ({ page }) => {
  const user = await createUser('DOULA')
  await finishSetup(user.id)
  await askCode(page, user.email)
  await page.getByLabel(t.code.label).fill((await readMail(user.email))!.code)
  await button(page, t.code.submit).click()
  await title(page, t.activate.title)
  await page.goto('/doula')
  await expect(page).toHaveURL('/connexion/activation')
  await expect(page.getByAltText(t.activate.qr)).toBeVisible()
  // La clé se voit sans rien ouvrir, par groupes de quatre
  await expect(page.locator('.secret')).toHaveText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/)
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

  // Les codes affichés sont les vrais : l'un d'eux ouvre une autre session
  await forgetPace(user.email)
  const other = new Client()
  await other.login(user.email)
  expect((await other.send('POST', '/api/mfa/verify', { recoveryCode: codes[0]! })).status).toBe(200)
})

test('une doula revient avec un code de secours', async ({ page }) => {
  const { user, recoveryCodes: codes } = await loginDoula()
  await forgetPace(user.email)
  await new Client().start(user.email)
  await page.goto((await readMail(user.email))!.link, { waitUntil: 'networkidle' })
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
})

test('une doula revient avec son application', async ({ page }) => {
  const { user, secret } = await loginDoula()
  await forgetLastTotp(user.id)
  await forgetPace(user.email)
  await askCode(page, user.email)
  await page.getByLabel(t.code.label).fill((await readMail(user.email))!.code)
  await button(page, t.code.submit).click()
  await title(page, t.verify.title)
  await page.waitForLoadState('networkidle')
  await page.getByLabel(t.verify.label).fill(totpNow(secret))
  await button(page, t.verify.submit).click()
  await expect(page).toHaveURL('/doula')
})

test('activer sans téléphone, au clavier seulement, avec la clé en texte', async ({ page, context, browserName }) => {
  // Seul Chromium demande cette permission. Ailleurs, le test lit la clé affichée au lieu du presse-papiers.
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const reach = async (target: Locator) => {
    for (let i = 0; i < 8 && !await target.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab')
    await expect(target).toBeFocused()
  }
  const user = await createUser('DOULA')
  await finishSetup(user.id)
  const requests: string[] = []
  page.on('request', request => requests.push(request.url()))
  await askCode(page, user.email)
  await reach(page.getByLabel(t.code.label))
  await page.keyboard.type((await readMail(user.email))!.code)
  await page.keyboard.press('Enter')
  await title(page, t.activate.title)
  await expect(page.locator('.secret')).toHaveText(/\w{4} \w{4}/)

  const copy = button(page, t.activate.copy)
  await reach(copy)
  await page.keyboard.press('Enter')
  await expect(page.getByText(t.activate.copied)).toBeVisible()
  // Ce que KeePassXC reçoit : la clé, sans espace
  const secret = browserName === 'chromium'
    ? await page.evaluate(() => navigator.clipboard.readText())
    : (await page.locator('.secret').innerText()).replace(/\s/g, '')
  expect(secret).toMatch(/^[A-Z2-7]{32}$/)

  // Le conseil pour l'ordinateur vient après la clé, dans l'ordre de la page
  await reach(page.getByText(t.activate.noPhone))
  await page.keyboard.press('Enter')
  await expect(page.getByText(t.activate.computer)).toBeVisible()

  const field = page.getByLabel(t.activate.label)
  await reach(field)
  await page.keyboard.type(totpNow(secret))
  await page.keyboard.press('Enter')
  await title(page, t.recovery.title)

  // La clé ne reste nulle part.
  expect(await page.content()).not.toContain(secret.slice(0, 4) + ' ' + secret.slice(4, 8))
  expect(await page.evaluate(() => JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }]))).not.toContain(secret)
  expect(requests.join()).not.toContain(secret)
  await page.goto('/doula/compte', { waitUntil: 'networkidle' })
  expect(await page.content()).not.toContain(secret)
})

test('la connexion ne charge ni 3D ni animation, et reste légère', async ({ page }) => {
  const files: string[] = [], weights: Promise<number>[] = []
  page.on('response', (response) => {
    // Firefox annonce deux fois une police déjà chargée d'avance : un fichier ne pèse qu'une fois
    if (files.includes(response.url())) return
    files.push(response.url())
    weights.push(response.body().then(({ length }) => length, () => 0))
  })
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  expect(files.filter(file => /three|gsap|lenis|facade|dev\/design/.test(file))).toEqual([])
  // Chaque fichier compte, même celui qui arrive en dernier
  expect((await Promise.all(weights)).reduce((sum, n) => sum + n, 0) / 1024).toBeLessThan(500)
})

test('la page d\'accueil propose « Mon espace » dès le HTML du serveur, sans décalage', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const user = await createUser()
  expect(await (await request.get('/')).text()).toContain(fr.landing.header.login)
  await askCode(page, user.email)
  await page.getByLabel(t.code.label).fill((await readMail(user.email))!.code)
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/espace')

  const response = await page.goto('/')
  const html = (await response!.text()).replace(/<script[\s\S]*?<\/script>/g, '')
  expect(html).toContain(fr.landing.header.space)
  expect(html).not.toContain(`>${fr.landing.header.login}<`)
  await page.waitForLoadState('networkidle')
  // Chromium seul sait mesurer les décalages
  const shift = await page.evaluate(() => new Promise<number>((resolve) => {
    if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return resolve(0)
    let sum = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { value: number })[]) sum += entry.value
    }).observe({ type: 'layout-shift', buffered: true })
    setTimeout(() => resolve(sum), 500)
  }))
  expect(shift).toBeLessThan(0.02)
})
