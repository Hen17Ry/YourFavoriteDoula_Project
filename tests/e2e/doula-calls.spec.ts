import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../../i18n/locales/fr.json' with { type: 'json' }
import { db } from '../db/factories'
import { BASE, dropMails, loginDoula, unknownEmail } from './client'
import { waitMail } from './agenda'
import { checkScreen } from './screen'
import { expect, test } from './test'

const captures = 'design/captures/doula'
test.use({ timezoneId: 'Europe/Paris' })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const h = fr.doula.hours, c = fr.doula.calls
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE

test('la doula règle ses horaires, voit un conflit, annule un appel et note le précédent', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  const { client, user } = await loginDoula()
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })

  // Rien n'est encore réglé : l'accueil dit quoi faire
  await page.goto('/doula', { waitUntil: 'networkidle' })
  await check(page, '01-debut')
  await page.getByRole('link', { name: fr.doula.missingAction }).click()

  await button(`${h.edit} : ${h.days[1]}`).click()
  await expect(page.getByText(h.closedHelp)).toBeVisible()
  await button(h.add).click()
  await button(h.add).click()
  await expect(page.getByLabel(h.from, { exact: true }).nth(1)).toHaveValue('780')
  await page.getByLabel(h.from, { exact: true }).nth(1).selectOption('600')
  await button(fr.account.save).click()
  await expect(page.getByRole('alert').filter({ hasText: h.rangeError })).toBeVisible()
  await page.getByLabel(h.from, { exact: true }).nth(1).selectOption('840')
  await check(page, '02-lundi')
  await button(fr.account.save).click()
  await expect(page.getByRole('status').filter({ hasText: h.saved })).toBeVisible()
  await expect(page.getByText('9 h à 12 h, 14 h à 16 h')).toBeVisible()
  await expect(button(`${h.edit} : ${h.days[1]}`)).toBeFocused()

  // Cet agenda ne doit pas servir aux réservations des autres tests
  await db.doulaCalendar.update({ where: { doulaId: user.id }, data: { createdAt: new Date('2100-01-01') } })
  await button(`${h.edit} : ${h.link}`).click()
  await page.getByLabel(h.newLink).fill('http://visio.example.com')
  await button(fr.account.save).click()
  await expect(page.getByText(h.linkError)).toBeVisible()
  await expect(page.getByLabel(h.newLink)).toBeFocused()
  await page.getByLabel(h.newLink).fill('https://visio.example.com/appel')
  await button(fr.account.save).click()
  await expect(page.getByText('https://visio.example.com/appel')).toBeVisible()
  await button(`${h.edit} : ${h.rules}`).click()
  await page.getByLabel(h.max).selectOption('2')
  await check(page, '03-regles')
  await button(fr.account.save).click()
  await expect(page.getByText(`${h.max} : 2 appels`)).toBeVisible()

  await button(h.new).click()
  await check(page, '04-date')
  await button(fr.account.save).click()
  await expect(page.getByText(`${h.isBlocked}, ${h.allDayValue}`)).toBeVisible()
  await button(new RegExp(`^${h.removeException.replace('{what}', '')}`)).click()
  await expect(page.getByText(h.noException)).toBeVisible()

  // Deux appels : demain à une heure impossible, et un qui vient de finir
  const email = unknownEmail()
  const time = (start: number) => ({ startsAt: new Date(start), endsAt: new Date(start + 20 * MINUTE) })
  const night = new Date(Date.now() + 2 * DAY).setUTCHours(2, 0, 0, 0)
  const call = { doulaId: user.id, timezone: 'America/Toronto' }
  await db.discoveryCall.create({ data: { ...call, id: randomUUID(), firstName: 'Nina', email, channel: 'PHONE', phone: '+15145550123', ...time(night) } })
  await db.discoveryCall.create({ data: { ...call, id: randomUUID(), firstName: 'Inès', email: unknownEmail(), ...time(Date.now() - 40 * MINUTE) } })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByText('Un appel déjà pris ne tient plus dans tes horaires.')).toBeVisible()
  await check(page, '05-disponibilites')
  await page.getByRole('link', { name: h.seeConflicts }).click()
  await expect(page.getByText(c.conflict)).toBeVisible()
  await page.locator('.row').filter({ hasText: 'Nina' }).getByRole('button').click()
  await expect(page.getByRole('link', { name: '+15145550123' })).toHaveAttribute('href', 'tel:+15145550123')
  await expect(page.getByText(/^Chez elle/)).toBeVisible()
  await button(c.cancel).click()
  await page.getByLabel(c.note).fill('Je suis désolée, choisis une autre heure.')
  await check(page, '06-annuler')
  await button(c.cancelSubmit).click()
  await expect(page.getByRole('status').filter({ hasText: c.cancelled })).toBeVisible()
  const mail = await waitMail(email, 'Appel annulé')
  expect(mail.text).toContain('Je suis désolée, choisis une autre heure.')
  await dropMails(email)

  await page.locator('.row').filter({ hasText: 'Inès' }).getByRole('button').click()
  await button(c.absent).click()
  await expect(page.getByRole('status').filter({ hasText: c.marked })).toBeVisible()
  await check(page, '07-appels')

  await page.getByRole('link', { name: fr.space.home, exact: true }).click()
  await expect(page.getByText(fr.doula.none)).toBeVisible()
  await db.discoveryCall.create({ data: { ...call, id: randomUUID(), firstName: 'Zoé', email: unknownEmail(), ...time(night) } })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByText('Zoé, en visio')).toBeVisible()
  await check(page, '08-accueil')
  expect(errors).toEqual([])
})
