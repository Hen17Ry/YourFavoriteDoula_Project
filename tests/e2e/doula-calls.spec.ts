import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import { db } from '../db/factories'
import { age, forgetLastTotp, totpNow, BASE, dropMails, loginDoula, unknownEmail } from './client'
import { test, waitMail } from './agenda'
import { checkScreen, openFromMenu } from './screen'
import { expect } from './test'

const captures = 'design/captures/doula'
test.use({ timezoneId: 'Europe/Paris' })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const h = fr.doula.hours, c = fr.doula.calls
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE

/** Une doula connectée dans la page, et tout ce que la console écrit de rouge. */
async function enter(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/status of 403/.test(message.text()) && errors.push(message.text()))
  const login = await loginDoula()
  await page.context().addCookies([{ name: '__Host-session', value: login.client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  return { ...login, errors, button: (name: string | RegExp) => page.getByRole('button', { name, exact: true }) }
}

test('la doula règle ses horaires, son lien, ses règles et une date', async ({ page, doula }) => {
  // Le verrou de l'agenda : cette doula-ci devient réservable pendant le test
  expect(doula.id).toBeTruthy()
  const { client, user, secret, errors, button } = await enter(page)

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

  await button(`${h.edit} : ${h.link}`).click()
  await page.getByLabel(h.newLink).fill('http://visio.example.com')
  await button(fr.account.save).click()
  await expect(page.getByText(h.linkError)).toBeVisible()
  await expect(page.getByLabel(h.newLink)).toBeFocused()
  await page.getByLabel(h.newLink).fill('https://visio.example.com/appel')
  // Connexion trop ancienne : ce lien part chez les mères, le code est redemandé, puis l'envoi repart tout seul
  await age(client.session!)
  await forgetLastTotp(user.id)
  await button(fr.account.save).click()
  await page.getByRole('dialog').getByLabel(fr.auth.verify.label).fill(totpNow(secret))
  await page.getByRole('dialog').getByRole('button', { name: fr.account.check.submit }).click()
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

  expect(errors).toEqual([])
})

test('la doula voit un conflit, annule un appel et note le précédent', async ({ page, doula }) => {
  expect(doula.id).toBeTruthy()
  const { user, errors, button } = await enter(page)
  await db.doulaCalendar.update({ where: { doulaId: user.id }, data: { meetingUrl: 'https://visio.example.com/appel' } })
  await db.availabilityHours.create({ data: { doulaId: user.id, weekday: 1, startMinute: 540, endMinute: 720 } })
  // Deux appels : demain à une heure impossible, et un qui vient de finir
  const email = unknownEmail()
  const time = (start: number) => ({ startsAt: new Date(start), endsAt: new Date(start + 20 * MINUTE) })
  const night = new Date(Date.now() + 2 * DAY).setUTCHours(2, 0, 0, 0)
  const call = { doulaId: user.id, timezone: 'America/Toronto' }
  await db.discoveryCall.create({ data: { ...call, id: randomUUID(), firstName: 'Nina', email, channel: 'PHONE', phone: '+15145550123', ...time(night) } })
  await db.discoveryCall.create({ data: { ...call, id: randomUUID(), firstName: 'Inès', email: unknownEmail(), ...time(Date.now() - 40 * MINUTE) } })
  await page.goto('/doula/agenda/horaires', { waitUntil: 'networkidle' })
  await expect(page.getByText('Un appel déjà pris ne tient plus dans vos horaires.')).toBeVisible()
  await check(page, '05-disponibilites')
  await page.getByRole('link', { name: h.seeConflicts }).click()
  await expect(page.getByText(c.conflict)).toBeVisible()
  await page.locator('.entry').filter({ hasText: 'Nina' }).getByRole('button').click()
  await expect(page.getByRole('link', { name: '+15145550123' })).toHaveAttribute('href', 'tel:+15145550123')
  await expect(page.getByText(/^Chez elle/)).toBeVisible()
  await button(c.cancel).click()
  await page.getByLabel(c.note).fill('Va sur visio.piege.fr')
  await button(c.cancelSubmit).click()
  await expect(page.getByText(c.noteError)).toBeVisible()
  await expect(page.getByLabel(c.note)).toBeFocused()
  await page.getByLabel(c.note).fill('Je suis désolée, choisis une autre heure.')
  await check(page, '06-annuler')
  await button(c.cancelSubmit).click()
  await expect(page.getByRole('status').filter({ hasText: c.cancelled })).toBeVisible()
  const mail = await waitMail(email, 'Appel annulé')
  // Son mot se lit dans l'espace, pas dans l'e-mail
  expect(mail.text).toContain('un mot, dans votre espace')
  expect(mail.text).not.toContain('désolée')
  await dropMails(email)

  await page.locator('.entry').filter({ hasText: 'Inès' }).getByRole('button').click()
  await button(c.absent).click()
  await expect(page.getByRole('status').filter({ hasText: c.marked })).toBeVisible()
  await check(page, '07-appels')

  await openFromMenu(page, '/doula')
  await expect(page).toHaveURL('/doula')
  await expect(page.locator('main h1')).toBeVisible()
  await expect(page.locator('.next')).toHaveCount(0)
  await db.discoveryCall.create({ data: { ...call, id: randomUUID(), firstName: 'Zoé', email: unknownEmail(), ...time(night) } })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('.next h2')).toHaveText(fr.doula.nextWith.call.replace('{name}', 'Zoé'))
  await check(page, '08-accueil')
  expect(errors).toEqual([])
})
