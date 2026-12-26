import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { db } from '../db/factories'
import { age, Client, dropMails, forgetLastTotp, loginDoula, readMail, totpNow, unknownEmail } from './client'
import { test } from './agenda'
import { checkScreen } from './screen'
import { expect } from './test'

const captures = 'design/captures/invitation'
test.use({ timezoneId: 'America/Toronto' })
test.beforeAll(() => mkdir(captures, { recursive: true }))
test.describe.configure({ timeout: 90_000 })
const t = fr.invitation, s = fr.doula.setup
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('de l\'e-mail au premier créneau : invitation, double authentification, installation', async ({ page, doula }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/status of 403/.test(message.text()) && errors.push(`${new URL(page.url()).pathname} : ${message.text()}`))
  await db.doulaCalendar.update({ where: { doulaId: doula.id }, data: { meetingUrl: null } })
  const { client } = await loginDoula('ADMIN')
  const email = unknownEmail()
  await client.send('POST', '/api/admin/doulas/invite', { firstName: 'Maëlle', email })
  const { link } = (await readMail(email, 60, mails.invitation.subject))!

  await page.goto(link, { waitUntil: 'networkidle' })
  await expect(page).toHaveURL('/invitation')
  await check(page, '01-invitation')
  // Ouvrir la page n'a rien consommé
  expect(await db.doulaInvitation.count({ where: { doula: { email } } })).toBe(1)
  await button(page, t.submit).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/connexion/activation')
  // Sans la double authentification, rien d'autre ne s'ouvre
  await page.goto('/doula/installation')
  await expect(page).toHaveURL(/\/connexion\/activation/)
  await expect(page.locator('.secret')).toHaveText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/)
  const secret = (await page.locator('.secret').innerText()).replaceAll(' ', '')
  await page.waitForLoadState('networkidle')
  await page.getByLabel(fr.auth.activate.label).fill(totpNow(secret))
  await page.keyboard.press('Enter')
  await button(page, fr.auth.recovery.submit).click()

  await expect(page).toHaveURL('/doula/installation')
  await page.waitForLoadState('networkidle')
  // Le fuseau de l'appareil est déjà choisi
  await expect(page.getByLabel(fr.site.booking.zoneLabel)).toHaveValue('America/Toronto')
  await button(page, s.submit).click()
  await expect(page.getByText(s.daysError)).toBeVisible()
  await expect(page.getByRole('heading', { name: s.hours })).toBeFocused()
  for (const day of ['1', '2', '3', '4', '5'] as const) {
    await page.getByLabel(fr.doula.hours.days[day]).focus()
    await page.keyboard.press('Space')
  }
  await page.getByLabel(s.url).fill('visio.example.com')
  await button(page, s.submit).click()
  await expect(page.getByText(fr.doula.hours.linkError)).toBeVisible()
  await expect(page.getByLabel(s.url)).toBeFocused()
  await check(page, '02-installation')
  expect((await new Client().send('GET', '/api/calls/slots')).data.doulas).toEqual([])
  await page.getByLabel(s.url).fill('https://visio.example.com/maelle')
  // Elle a pris son temps : le code est redemandé, et rien n'est à réécrire
  await age((await page.context().cookies()).find(({ name }) => name === '__Host-session')!.value)
  await forgetLastTotp((await db.user.findUniqueOrThrow({ where: { email } })).id)
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByLabel(fr.auth.verify.label).fill(totpNow(secret))
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/doula')
  await expect(page.getByRole('heading', { level: 1, name: 'Bonjour Maëlle' })).toBeVisible()
  await check(page, '03-accueil')
  expect((await new Client().send('GET', '/api/calls/slots')).data.doulas).toMatchObject([{ firstName: 'Maëlle' }])
  await page.goto('/doula/installation')
  await expect(page).toHaveURL('/doula')
  await page.goto('/doula/clientes', { waitUntil: 'networkidle' })
  await check(page, '04-clientes')
  expect(errors).toEqual([])

  // Le même lien, une seconde fois
  await page.context().clearCookies()
  await page.goto('about:blank')
  await page.goto(link, { waitUntil: 'networkidle' })
  await button(page, t.submit).click()
  await expect(page.getByRole('heading', { level: 1, name: t.expired })).toBeFocused()
  await check(page, '05-expire')
  await dropMails(email)
})
