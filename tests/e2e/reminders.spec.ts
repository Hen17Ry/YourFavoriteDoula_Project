import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import { createCallDoula, createOffer, db } from '../db/factories'
import { BASE, dropMails, forgetPace, loginDoula, loginMother, readMail } from './client'
import { checkScreen } from './screen'
import { expect, test } from './test'

/** Les liens des rappels, et les notifications sur l'appareil (étape 12C). */
const captures = 'design/captures/rappels'
const DAY = 24 * 60 * 60_000
test.use({ timezoneId: 'Europe/Paris' })
test.beforeAll(() => mkdir(captures, { recursive: true }))
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const session = (value: string) => ({ name: '__Host-session', value, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' as const })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function solo(motherId: string, doulaId?: string) {
  const doula = doulaId ?? (await createCallDoula()).id, offer = await createOffer(), startsAt = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000 + 5 * DAY)
  const { id: enrollmentId } = await db.enrollment.create({ data: { userId: motherId, offerId: offer.id, doulaId: doula, includedAppointments: 5, startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 90 * DAY) } })
  return db.appointment.create({ data: { enrollmentId, doulaId: doula, startsAt, endsAt: new Date(startsAt.getTime() + 90 * 60_000) } })
}

test('un lien d\'e-mail ouvre le bon formulaire et ne change rien ; sans connexion, il demande de se connecter', async ({ page }) => {
  const { client, user } = await loginMother(), { id } = await solo(user.id)
  const read = () => db.appointment.findUniqueOrThrow({ where: { id } }), before = await read()
  await page.goto(`/espace/rendez-vous?annuler=${id}`, { waitUntil: 'networkidle' })
  await expect(page).toHaveURL(/\/connexion/)
  await page.context().addCookies([session(client.session!)])
  await page.goto(`/espace/rendez-vous?annuler=${id}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.agenda.cancelText)).toBeVisible()
  await page.goto(`/espace/rendez-vous?deplacer=${id}`, { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: fr.agenda.moveTitle })).toBeVisible()
  // Le rendez-vous d'une autre : rien ne s'ouvre
  await page.goto(`/espace/rendez-vous?annuler=${randomUUID()}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.agenda.cancelText)).toHaveCount(0)
  expect(await read()).toEqual(before)
  await page.getByRole('button', { name: new RegExp(`^${fr.agenda.calendar}`) }).click()
  await expect(page.getByRole('link', { name: fr.agenda.add.outlook })).toBeVisible()
  await check(page, '01-agenda')
})

test('sans connexion, l\'action demandée par l\'e-mail revient après le code, et après le lien', async ({ page }) => {
  const { user } = await loginMother(), { id } = await solo(user.id), path = `/espace/rendez-vous?annuler=${id}`
  for (const way of ['code', 'link'] as const) {
    await page.context().clearCookies()
    await forgetPace(user.email)
    await page.goto(path, { waitUntil: 'networkidle' })
    await page.getByLabel(fr.auth.email.label).fill(user.email)
    await button(page, fr.auth.email.submit).click()
    await expect(page.getByRole('heading', { level: 1, name: fr.auth.code.title })).toBeVisible()
    const mail = (await readMail(user.email))!
    if (way === 'code') {
      await page.getByLabel(fr.auth.code.label).fill(mail.code)
      await page.keyboard.press('Enter')
    }
    else {
      await page.goto(mail.link, { waitUntil: 'networkidle' })
      await button(page, fr.auth.link.submit).click()
    }
    await expect(page).toHaveURL(path)
    await expect(page.getByText(fr.agenda.cancelText)).toBeVisible()
    await dropMails(user.email)
  }
  expect((await db.appointment.findUniqueOrThrow({ where: { id } })).status).toBe('SCHEDULED')
})

test('la doula : le lien ouvre la bonne ligne, et elle ajoute l\'heure à son agenda', async ({ page }) => {
  const { client, user: doula } = await loginDoula(), { user: mother } = await loginMother(), { id } = await solo(mother.id, doula.id)
  await page.context().addCookies([session(client.session!)])
  await page.goto(`/doula/agenda?annuler=${id}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.doula.agenda.cancelText)).toBeVisible()
  await button(page, fr.agenda.keep).click()
  await button(page, fr.agenda.calendar).click()
  expect(new URL((await page.getByRole('link', { name: fr.agenda.add.google }).getAttribute('href'))!).searchParams.get('location')).toBe(`${BASE}/doula/appel/${id}`)
  await check(page, '02-agenda-doula')
  expect((await db.appointment.findUniqueOrThrow({ where: { id } })).status).toBe('SCHEDULED')
})

for (const [who, login, path] of [['mère', loginMother, '/espace/compte'], ['doula', loginDoula, '/doula/compte']] as const) {
  test(`rappels sur l'appareil, ${who} : activer, puis arrêter`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'une seule fois suffit : le service de notification est remplacé')
    const { client, user } = await login(), d = fr.account.device, endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`
    // Un vrai service de notification demande Internet, et Chromium refuse ici le certificat de test d'un service worker : l'appareil est
    // remplacé, avec son accord. La page, la route et la base sont les vraies
    await page.addInitScript((address) => {
      let isOn = false
      const subscription = { endpoint: address }
      const registration = { pushManager: { subscribe: async () => (isOn = true, subscription), getSubscription: async () => isOn ? subscription : null } }
      Object.defineProperty(ServiceWorkerContainer.prototype, 'ready', { get: () => Promise.resolve(registration) })
      ServiceWorkerContainer.prototype.getRegistration = async () => registration as unknown as ServiceWorkerRegistration
      Object.defineProperty(window, 'Notification', { value: { permission: 'granted', requestPermission: async () => 'granted' } })
    }, endpoint)
    await page.context().addCookies([session(client.session!)])
    await page.goto(path, { waitUntil: 'networkidle' })
    const row = page.getByRole('button', { name: `${d.edit} : ${d.label}` }), count = () => db.pushSubscription.count({ where: { userId: user.id } })
    await row.click()
    await button(page, d.turnOn).click()
    await expect(page.getByRole('status').filter({ hasText: d.savedOn })).toBeVisible()
    expect(await count()).toBe(1)
    await row.click()
    await check(page, who === 'mère' ? '03-appareil' : '04-appareil-doula')
    await button(page, d.turnOff).click()
    await expect(page.getByRole('status').filter({ hasText: d.savedOff })).toBeVisible()
    expect(await count()).toBe(0)
  })
}
