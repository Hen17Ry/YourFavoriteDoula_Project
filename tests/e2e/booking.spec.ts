import { mkdir, readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import fr from '../texts'
import { formatMoment, formatTime } from '../../shared/utils/zones'
import { createCallDoula, db } from '../db/factories'
import { BASE, Client, dropMails, loginMother, readMail, unknownEmail } from './client'
import { askCall, test, waitMail } from './agenda'
import { checkScreen } from './screen'
import { expect } from './test'

const captures = 'design/captures/appel'
const MONTREAL = 'America/Toronto'
test.use({ timezoneId: MONTREAL })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const t = fr.site.booking
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const when = (slot: string) => formatMoment(Date.parse(slot), MONTREAL)
const hours = (page: Page) => page.locator('.hour')
const submit = (page: Page) => page.locator('.who .btn')
/** Le code reçu par e-mail, recopié à l'écran. L'appel n'existe qu'après. */
async function confirm(page: Page, email: string) {
  await expect(page.getByRole('heading', { level: 1, name: fr.auth.code.titleHeld })).toBeVisible()
  expect(await db.discoveryCall.count({ where: { email } })).toBe(0)
  await page.getByLabel(fr.auth.code.label).fill((await readMail(email, 60, mails.booking.subject))!.code)
  await page.getByRole('button', { name: fr.auth.code.submitHeld }).click()
  await expect(page.getByRole('heading', { level: 1, name: fr.call.newTitle })).toBeVisible()
}

test('réserver, déplacer, puis annuler, en moins d\'une minute', { tag: '@lourd' }, async ({ page, doula }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  const email = unknownEmail()
  const [slot] = await doula.slots()

  const start = Date.now()
  await page.goto('/reserver')
  await expect(page.getByText('Heures de Toronto')).toBeVisible()
  await hours(page).filter({ hasText: new RegExp(`^${formatTime(Date.parse(slot!), MONTREAL)}$`) }).click()
  await page.getByLabel(t.firstName).pressSequentially('Nina')
  await page.getByLabel(t.email).pressSequentially(email)
  await page.getByRole('checkbox', { name: fr.auth.signup.terms }).check()
  await page.getByRole('button', { name: t.submit.replace('{when}', when(slot!)) }).click()
  await expect(page.getByText(when(slot!))).toBeVisible()
  await check(page, '02-confirmer')
  await confirm(page, email)
  const seconds = (Date.now() - start) / 1000
  console.log(`Parcours de réservation : ${seconds.toFixed(1)} s`)
  expect(seconds).toBeLessThan(60)
  await expect(page.getByText(`${when(slot!)}, heure de Toronto.`)).toBeVisible()
  await check(page, '03-reserve')

  await page.getByRole('button', { name: fr.agenda.calendar }).click()
  // Google et Outlook : le même titre, la même heure, et une adresse qui demande d'être connectée
  const google = new URL((await page.getByRole('link', { name: fr.agenda.add.google }).getAttribute('href'))!)
  expect(google.searchParams.get('text')).toBe('Rendez-vous YourFavoriteDoula')
  expect(google.searchParams.get('location')).toMatch(/\/espace\/appel\/[\w-]+$/)
  await check(page, '03b-agenda')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: fr.agenda.add.file }).click()])
  const file = await readFile(await download.path(), 'utf8')
  expect(file).toContain(`DTSTART:${slot!.replace(/[-:]|\.000/g, '')}`)
  expect(file.replace(/YourFavoriteDoula/g, '')).not.toMatch(/doula|grossesse|bébé/i)
  const mail = await waitMail(email, 'Votre appel')
  expect(mail.subject).toBe(`Votre appel : ${when(slot!)}`)
  expect(mail.files[0]).toContain(`UID:${file.match(/UID:(\S+)/)![1]}`)

  await page.getByRole('button', { name: fr.call.move }).click()
  await expect(page.getByRole('heading', { level: 1, name: fr.call.moveTitle })).toBeFocused()
  await page.locator('.day').nth(1).click()
  await hours(page).first().click()
  await check(page, '04-deplacer')
  await page.locator('main form .btn').click()
  await expect(page.getByText(fr.call.moved)).toBeVisible()
  const moved = await db.discoveryCall.findFirstOrThrow({ where: { email } })
  expect(moved.startsAt.toISOString()).not.toBe(slot)
  expect(await doula.slots()).toContain(slot)

  // Le lien de l'e-mail mène à son espace : l'ouvrir ne change rien
  await page.goto('about:blank')
  const link = (await waitMail(email, 'Nouvelle heure')).text.match(/https:\S+\/rendez-vous\/appel/)![0]
  await page.goto(link)
  await page.getByRole('button', { name: fr.call.cancel }).click()
  await check(page, '05-annuler')
  expect((await db.discoveryCall.findFirstOrThrow({ where: { email } })).status).toBe('BOOKED')
  await page.getByRole('button', { name: fr.call.cancelSubmit }).click()
  await expect(page.getByText(fr.call.cancelled)).toBeVisible()
  await waitMail(email, 'Appel annulé')
  await waitMail(doula.email, 'Appel annulé')
  expect(errors).toEqual([])
  await dropMails(email)
  await dropMails(doula.email)
})

test('au clavier seulement, avec le téléphone et un autre fuseau', async ({ page, doula, browserName }) => {
  const email = unknownEmail()
  await page.goto('/reserver', { waitUntil: 'networkidle' })
  await check(page, '01-reserver')
  await page.getByRole('button', { name: t.zoneChange }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel(t.zoneLabel)).toBeFocused()
  await page.getByLabel(t.zoneLabel).selectOption('Africa/Porto-Novo')
  await expect(page.getByText('Heures de Porto-Novo')).toBeVisible()
  // Safari ne va aux boutons radio avec Tab que si on l'a réglé ; Option+Tab marche toujours
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  await page.keyboard.press(tab)
  await expect(page.locator('.day input').first()).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.day input').nth(1)).toBeChecked()
  await page.keyboard.press(tab)
  await page.keyboard.press('Space')
  await expect(page.locator('.hour input:checked')).toHaveCount(1)
  await page.getByLabel(t.firstName).focus()
  await page.keyboard.type('Aïcha')
  await page.keyboard.press(tab)
  await page.keyboard.type(email)
  await page.keyboard.press(tab)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByLabel(t.phone)).toBeVisible()
  // Oubli du numéro : le champ est annoncé, le reste est gardé
  await page.getByLabel(t.email).press('Enter')
  await expect(page.getByLabel(t.phone)).toBeFocused()
  await expect(page.getByText(t.phoneError)).toBeVisible()
  await check(page, '06-telephone')
  await page.keyboard.type('+229 01 97 00 00 00')
  // Oubli de la case : dit, et tout le reste est gardé
  await page.keyboard.press('Enter')
  await expect(page.getByRole('checkbox', { name: fr.auth.signup.terms })).toBeFocused()
  await expect(page.getByText(t.termsError)).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('Enter')
  await confirm(page, email)
  expect(await db.discoveryCall.findFirstOrThrow({ where: { email } })).toMatchObject({ channel: 'PHONE', phone: '+2290197000000', timezone: 'Africa/Porto-Novo', doulaId: doula.id })
  await waitMail(email, 'Votre appel')
  await dropMails(email)
  await dropMails(doula.email)
})

test('créneau pris entre-temps : rien n\'est perdu, une autre heure suffit', async ({ page, doula }) => {
  const [slot] = await doula.slots()
  const email = unknownEmail(), other = unknownEmail()
  await page.goto('/reserver', { waitUntil: 'networkidle' })
  await hours(page).filter({ hasText: new RegExp(`^${formatTime(Date.parse(slot!), MONTREAL)}$`) }).click()
  await page.getByLabel(t.firstName).fill('Nina')
  await page.getByLabel(t.email).fill(email)
  await page.getByRole('checkbox', { name: fr.auth.signup.terms }).check()
  expect((await askCall(new Client(), slot!, doula.id, { email: other })).status).toBe(200)
  await submit(page).click()
  await expect(page.getByText(t.taken)).toBeVisible()
  await expect(page.locator('.picker legend').first()).toBeFocused()
  await expect(page.getByLabel(t.firstName)).toHaveValue('Nina')
  await expect(page.getByLabel(t.email)).toHaveValue(email)
  await check(page, '07-prise')
  await hours(page).first().click()
  await submit(page).click()
  await confirm(page, email)
  for (const to of [email, other, doula.email]) await dropMails(to)
})

test('aucune heure libre : la page le dit et propose une suite', async ({ page, doula }) => {
  await db.availabilityHours.deleteMany({ where: { doulaId: doula.id } })
  await page.goto('/reserver', { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: t.none.title })).toBeVisible()
  await expect(page.getByLabel(t.firstName)).toBeHidden()
  await check(page, '08-aucune')
  await page.getByRole('link', { name: t.none.programLink }).click()
  await expect(page).toHaveURL(/#programme$/)
})

test('lien ouvert sur un autre appareil : la mère relit l\'heure, la doula et le numéro, puis confirme', async ({ page, doula }) => {
  const [slot] = await doula.slots(), email = unknownEmail()
  await askCall(new Client(), slot!, doula.id, { email, phone: '+33612345678', timezone: MONTREAL })
  const { token } = (await readMail(email, 60, mails.booking.subject))!
  await page.goto(`/connexion/lien#${token}`)
  await page.getByRole('button', { name: fr.auth.link.submit }).click()
  await expect(page.getByRole('heading', { level: 1, name: fr.call.waiting.title })).toBeVisible()
  await expect(page.getByText('+33612345678')).toBeVisible()
  await expect(page.getByText(when(slot!))).toBeVisible()
  expect(await db.discoveryCall.count({ where: { email } })).toBe(0)
  await check(page, '10-a-confirmer')
  await page.getByRole('button', { name: fr.call.waiting.yes }).click()
  await expect(page.getByRole('heading', { level: 1, name: fr.call.newTitle })).toBeVisible()
  expect(await db.discoveryCall.count({ where: { email, status: 'BOOKED' } })).toBe(1)
  await dropMails(email)
  await dropMails(doula.email)
})

test('ancien lien d\'un e-mail : il n\'ouvre plus rien, et mène à la connexion', async ({ page, doula }) => {
  expect(doula.id).toBeTruthy()
  await page.goto(`/mon-appel#${'a'.repeat(43)}`)
  await expect(page.getByRole('heading', { level: 1, name: fr.call.oldTitle })).toBeVisible()
  await expect(page).toHaveURL(`${BASE}/mon-appel`)
  await check(page, '09-ancien-lien')
  await page.getByRole('link', { name: fr.call.oldAction }).click()
  await expect(page).toHaveURL(/\/connexion\?retour=/)
})

test('une mère connectée réserve sans rien confirmer, et ne peut pas prendre un second appel', async ({ page, doula }) => {
  const { client, user } = await loginMother()
  await db.user.update({ where: { id: user.id }, data: { firstName: 'Claire' } })
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto('/reserver', { waitUntil: 'networkidle' })
  await expect(page.getByText(`Réservé pour Claire, ${user.email}`)).toBeVisible()
  await expect(page.getByLabel(t.email)).toHaveCount(0)
  await check(page, '10-connectee')
  await hours(page).first().click()
  await submit(page).click()
  await expect(page.getByRole('heading', { level: 1, name: fr.call.newTitle })).toBeVisible()
  expect((await db.discoveryCall.findFirstOrThrow({ where: { email: user.email } })).userId).toBe(user.id)
  await page.goto('/reserver', { waitUntil: 'networkidle' })
  await hours(page).first().click()
  await submit(page).click()
  await expect(page.getByText(t.already)).toBeVisible()
  for (const to of [user.email, doula.email]) await dropMails(to)
})

test('plusieurs doulas : l\'heure d\'abord, la doula si on veut, une autre si elle vient d\'être prise', { tag: '@lourd' }, async ({ page, doula }) => {
  const other = await createCallDoula()
  await db.user.update({ where: { id: doula.id }, data: { firstName: 'Awa' } })
  await db.user.update({ where: { id: other.id }, data: { firstName: 'Noor' } })
  const [slot] = await doula.slots()
  const book = (doulaId: string) => askCall(new Client(), slot!, doulaId)
  const hour = hours(page).filter({ hasText: new RegExp(`^${formatTime(Date.parse(slot!), MONTREAL)}$`) })
  const email = unknownEmail()

  await page.goto('/reserver', { waitUntil: 'networkidle' })
  await expect(page.getByText(t.anyone)).toBeVisible()
  await hour.click()
  // Son prénom est là avant la confirmation
  await expect(page.locator('.with')).toHaveText(/^Avec (?:Awa|Noor)\.$/)
  await page.getByRole('button', { name: t.choose }).click()
  await expect(page.getByRole('radio', { name: t.any })).toBeFocused()
  await page.getByRole('radio', { name: /^Awa/ }).check()
  await expect(page.locator('.with')).toHaveText('Avec Awa.')
  await page.getByLabel(t.firstName).fill('Nina')
  await page.getByLabel(t.email).fill(email)
  await page.getByRole('checkbox', { name: fr.auth.signup.terms }).check()
  await check(page, '11-deux-doulas')

  expect((await book(doula.id)).status).toBe(200)
  await submit(page).click()
  await expect(page.getByText(t.other.replace('{doula}', 'Awa').replace('{other}', 'Noor'))).toBeVisible()
  // Rien n'est réservé sans son accord
  expect(await db.discoveryCall.count({ where: { email } })).toBe(0)
  await check(page, '12-une-autre')
  await page.getByRole('button', { name: t.submitWith.replace('{doula}', 'Noor') }).click()
  await confirm(page, email)
  await expect(page.getByText(/en vidéo avec Noor/)).toBeVisible()
  const call = await db.discoveryCall.findFirstOrThrow({ where: { email } })
  expect([call.doulaId, call.startsAt.toISOString()]).toEqual([other.id, slot])

  // Noor n'a plus aucune place : l'écran propose clairement une autre doula
  await db.availabilityHours.deleteMany({ where: { doulaId: other.id } })
  await page.goto('/espace/rendez-vous/appel')
  await page.getByRole('button', { name: fr.call.move }).click()
  await expect(page.getByText(fr.call.other.replace('{doula}', 'Noor'))).toBeVisible()
  await hours(page).first().click()
  await expect(page.locator('.with')).toHaveText('Avec Awa.')
  await check(page, '13-deplacer-ailleurs')
  await page.locator('main form .btn').click()
  await expect(page.getByText(fr.call.moved)).toBeVisible()
  expect((await db.discoveryCall.findFirstOrThrow({ where: { email } })).doulaId).toBe(doula.id)
  for (const to of [email, doula.email, other.email]) await dropMails(to)
})
