import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import { createOffer, createUser, db, giveProgram } from '../db/factories'
import type { Client } from './client'
import { BASE, dropMails, loginDoula, loginMother } from './client'
import { test, waitMail } from './agenda'
import { checkScreen, openMenu } from './screen'
import { expect } from './test'

const captures = 'design/captures/etape8'
test.use({ timezoneId: 'Europe/Paris', colorScheme: 'light' })
test.describe.configure({ mode: 'parallel', timeout: 180_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const a = fr.agenda, d = fr.doula.agenda, s = fr.doula.session
const MINUTE = 60_000, DAY = 86_400_000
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
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const starts = (text: string) => new RegExp(`^${text}`)
/** Un accompagnement individuel avec cette doula, cinq rendez-vous à prendre. */
async function follow(userId: string, doulaId: string) {
  const offer = await createOffer()
  return db.enrollment.create({ data: { userId, offerId: offer.id, doulaId, includedAppointments: 5, startsAt: after(-DAY), endsAt: after(150 * DAY) } })
}
const put = (enrollmentId: string, doulaId: string, startsAt: Date, status: 'SCHEDULED' | 'NO_SHOW' | 'CANCELLED' = 'SCHEDULED') =>
  db.appointment.create({ data: { enrollmentId, doulaId, startsAt, endsAt: new Date(startsAt.getTime() + 90 * MINUTE), status } })
const hours = (page: Page) => page.locator('form input[name$="-hour"]')
/** L'étiquette, comme au doigt : le bouton rond lui-même est caché. */
const pickLast = (page: Page) => page.locator('form label.hour').last().click()

test('séances : le lien n\'existe que dix minutes avant, et la séance devient l\'action de l\'accueil', async ({ page }) => {
  const { client, user } = await loginMother()
  const { cohort } = await giveProgram(user.id, { type: 'GROUP', firstSession: after(2 * DAY) })
  await enter(page, client, '/espace/rendez-vous')
  await expect(page.locator('#sessions')).toHaveText(a.sessions)
  await expect(page.locator('ol > li')).toHaveCount(6)
  expect(await page.content()).not.toContain('visio.example.com')
  await expect(page.getByRole('link', { name: starts(a.join) })).toHaveCount(0)
  await check(page, '01-mere-seances')
  await button(page, starts(a.calendar)).first().click()
  const file = page.waitForEvent('download')
  await button(page, a.add.file).click()
  const calendar = (await (await file).createReadStream().then(async (stream) => {
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks).toString()
  }))
  expect(calendar).toContain(a.event)
  expect(calendar.replace(a.event, '').replace(/YourFavoriteDoula/g, '')).not.toMatch(/doula|grossesse|bébé|visio\.example|Préparer/i)

  // Neuf minutes avant
  const first = await db.cohortSession.findFirstOrThrow({ where: { cohortId: cohort!.id, position: 1 } })
  await db.cohortSession.update({ where: { id: first.id }, data: { startsAt: after(9 * MINUTE), endsAt: after(69 * MINUTE) } })
  await page.goto('/espace', { waitUntil: 'networkidle' })
  // La séance passe en premier, avec un seul bouton plein : la rejoindre
  await expect(page.locator('.day .btn:not(.line)')).toHaveCount(1)
  await expect(page.locator('.day').getByRole('link', { name: fr.mother.event.joinsession })).toHaveAttribute('href', `/espace/appel/${first.id}`)
  await check(page, '02-mere-accueil-seance')
  await page.goto('/espace/rendez-vous', { waitUntil: 'networkidle' })
  await expect(page.getByRole('link', { name: starts(a.join) })).toHaveAttribute('href', `/espace/appel/${first.id}`)
  await check(page, '03-mere-rejoindre')

  // Terminée : plus de lien, aucun reproche
  await db.cohortSession.update({ where: { id: first.id }, data: { startsAt: after(-90 * MINUTE), endsAt: after(-MINUTE) } })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByRole('link', { name: starts(a.join) })).toHaveCount(0)
  await expect(page.getByText(a.missed)).toBeVisible()
})

test('la doula déplace puis annule une séance ; la mère est prévenue et voit la nouvelle date', async ({ page }) => {
  const mother = await loginMother(), doula = await loginDoula()
  const { cohort } = await giveProgram(mother.user.id, { type: 'GROUP', doulaId: doula.user.id, firstSession: after(4 * DAY) })
  await enter(page, doula.client, `/doula/groupes/${cohort!.id}`)
  await button(page, starts(s.move)).first().click()
  await page.getByLabel(s.day, { exact: true }).fill('2020-01-01')
  await button(page, s.moveSubmit).click()
  await expect(page.getByText(s.past)).toBeVisible()
  await check(page, '10-doula-deplacer-seance')
  await page.getByLabel(s.day, { exact: true }).fill(after(6 * DAY).toISOString().slice(0, 10))
  await page.getByLabel(s.hour, { exact: true }).selectOption({ index: 60 })
  await button(page, s.moveSubmit).click()
  await expect(page.getByText(s.moved)).toBeVisible()
  await waitMail(mother.user.email, 'Nouvelle heure')
  await button(page, starts(s.cancel)).nth(1).click()
  await check(page, '11-doula-annuler-seance')
  await button(page, s.cancelSubmit).click()
  await expect(page.getByText(s.cancelled)).toBeVisible()
  await waitMail(mother.user.email, 'Annulé')
  await enter(page, mother.client, '/espace/rendez-vous')
  await expect(page.getByText(a.sessionStates.moved, { exact: true })).toHaveCount(1)
  await expect(page.getByText(a.sessionStates.cancelled, { exact: true })).toHaveCount(1)
  await check(page, '04-mere-seances-changees')
  await dropMails(mother.user.email)
})

test('rendez-vous : réserver, déplacer, annuler, au clavier ; et l\'heure prise entre-temps', async ({ page, doula }) => {
  const { client, user } = await loginMother(), access = await follow(user.id, doula.id)
  await enter(page, client, '/espace/rendez-vous')
  await expect(page.getByText('Il vous reste 5 rendez-vous à réserver, sur 5.')).toBeVisible()
  await check(page, '05-mere-rien-de-prevu')
  await button(page, a.book).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: a.bookTitle })).toBeVisible()
  await button(page, a.bookEmpty).click()
  await expect(page.getByText(fr.site.booking.pick)).toBeVisible()
  // Pas demain : pile 24 heures avant, « Déplacer » disparaîtrait pendant le test
  await page.locator('form label.day').nth(2).click()
  const hour = hours(page).last()
  await hour.focus()
  await page.keyboard.press('Space')
  await expect(hour).toBeChecked()
  await check(page, '06-mere-choisir')
  await button(page, starts('Réserver \\S+ \\d')).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText(a.booked)).toBeVisible()
  await expect(page.getByText('Il vous reste 4 rendez-vous à réserver, sur 5.')).toBeVisible()
  await waitMail(user.email, 'C’est réservé')
  await waitMail(doula.email, 'C’est réservé')
  await check(page, '07-mere-reserve')

  const booked = await db.appointment.findFirstOrThrow({ where: { enrollmentId: access.id } })
  await button(page, starts(a.move)).click()
  await expect(page.getByRole('heading', { name: a.moveTitle })).toBeVisible()
  await page.locator('form label.day').nth(3).click()
  const other = hours(page).last()
  const value = await other.inputValue()
  await pickLast(page)
  // Une autre cliente prend cette heure pendant que la page est ouverte
  const rival = await follow((await createUser()).id, doula.id)
  const taken = await put(rival.id, doula.id, new Date(value))
  await button(page, starts('Déplacer à')).click()
  await expect(page.getByText(a.refused.taken)).toBeVisible()
  await check(page, '08-mere-heure-prise')
  await db.appointment.delete({ where: { id: taken.id } })
  await pickLast(page)
  await button(page, starts('Déplacer à')).click()
  await expect(page.getByText(a.moved)).toBeVisible()
  expect((await db.appointment.findUniqueOrThrow({ where: { id: booked.id } })).startsAt).not.toEqual(booked.startsAt)

  await button(page, starts(a.cancel)).click()
  await check(page, '09-mere-annuler')
  await button(page, a.cancelSubmit).click()
  await expect(page.getByText(a.cancelled)).toBeVisible()
  await expect(page.getByText('Il vous reste 5 rendez-vous à réserver, sur 5.')).toBeVisible()
  await waitMail(user.email, 'Annulé')
  await Promise.all([dropMails(user.email), dropMails(doula.email)])
})

test('moins de 24 heures, deux absences, programme suspendu, aucun suivi : chaque état dit quoi faire', async ({ page, doula }) => {
  const see = async (name: string, prepare: (userId: string) => Promise<unknown>, text: string) => {
    const { client, user } = await loginMother()
    await prepare(user.id)
    await enter(page, client, '/espace/rendez-vous')
    await expect(page.getByText(text).first()).toBeVisible()
    await check(page, name)
  }
  await see('12-mere-trop-tard', async id => put((await follow(id, doula.id)).id, doula.id, after(20 * 60 * MINUTE)), a.late)
  await expect(button(page, starts(a.move))).toHaveCount(0)
  await see('13-mere-absences', async (id) => {
    const { id: access } = await follow(id, doula.id)
    for (const n of [3, 5]) await put(access, doula.id, after(-n * DAY), 'NO_SHOW')
  }, a.absences)
  await expect(button(page, a.book)).toHaveCount(0)
  await see('14-mere-suspendue', async id => db.enrollment.update({ where: { id: (await follow(id, doula.id)).id }, data: { status: 'SUSPENDED' } }), 'Votre programme est suspendu')
  await expect(button(page, a.book)).toHaveCount(0)
  await see('15-mere-sans-suivi', async () => {}, a.none)
})

test('la doula : noter, rouvrir, déplacer, remettre en prévu', async ({ page, doula }) => {
  const { client } = await loginDoula('DOULA', undefined, doula)
  const claire = await db.user.update({ where: { id: (await createUser()).id }, data: { firstName: 'Claire' } }), access = await follow(claire.id, doula.id)
  await put(access.id, doula.id, after(-9 * DAY), 'NO_SHOW')
  const past = await put(access.id, doula.id, after(-3 * DAY)), cancelled = await put(access.id, doula.id, after(9 * DAY), 'CANCELLED')
  const soon = await put(access.id, doula.id, after(3 * DAY))
  await enter(page, client, '/doula')
  await expect(page.locator('.next h2')).toContainText('Claire')
  await check(page, '20-doula-accueil')
  await page.goto('/doula/agenda', { waitUntil: 'networkidle' })
  await check(page, '21-doula-rendez-vous')
  await button(page, d.absent).click()
  await expect(page.getByText(d.marked)).toBeVisible()
  expect((await db.appointment.findUniqueOrThrow({ where: { id: past.id } })).status).toBe('NO_SHOW')
  await check(page, '22-doula-rouvrir')
  await button(page, 'Rouvrir pour Claire').click()
  await expect(page.getByText('Claire peut réserver à nouveau.')).toBeVisible()

  await button(page, starts(d.see)).first().click()
  await check(page, '23-doula-rendez-vous-ouvert')
  await button(page, a.move).click()
  await pickLast(page)
  await button(page, starts('Déplacer à')).click()
  await expect(page.getByText(d.moved)).toBeVisible()
  expect((await db.appointment.findUniqueOrThrow({ where: { id: soon.id } })).moves).toBe(1)

  // L'heure du rendez-vous annulé est prise : refus clair, puis possible
  const rival = await follow((await createUser()).id, doula.id), taken = await put(rival.id, doula.id, cancelled.startsAt)
  await button(page, starts(`${fr.account.edit} :`)).first().click()
  await button(page, d.restore).click()
  await expect(page.getByText(d.refused.taken)).toBeVisible()
  await check(page, '24-doula-refus')
  await db.appointment.delete({ where: { id: taken.id } })
  await button(page, d.restore).click()
  await expect(page.getByText(d.restored)).toBeVisible()
  await waitMail(claire.email, 'C’est réservé')
  await dropMails(claire.email)
})

test('nuit et navigation au pouce', async ({ page }) => {
  const { client, user } = await loginMother()
  await giveProgram(user.id, { type: 'GROUP', firstSession: after(2 * DAY) })
  await enter(page, client, '/espace')
  await check(page, '30-mere-accueil')
  for (const path of ['/espace/programme', '/espace/rendez-vous', '/espace/messages', '/espace/carnet']) {
    // Les cinq entrées tiennent en bas du téléphone, sans passer par « Plus »
    await page.getByRole('navigation').locator(`a[href="${path}"]`).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await page.waitForLoadState('networkidle')
  }
  await page.goto('/espace/rendez-vous', { waitUntil: 'networkidle' })
  await openMenu(page)
  await button(page, fr.program.night).click()
  await expect(page.locator('.shell')).toHaveClass(/light-night/)
  await check(page, '31-mere-nuit')
})
