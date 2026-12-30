import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import listen from '../../i18n/pages/ecoute.fr.json' with { type: 'json' }
import text from '../../i18n/pages/pause.fr.json' with { type: 'json' }
import fr from '../texts'
import { db, giveProgram } from '../db/factories'
import type { Client } from './client'
import { BASE, dropMails, loginDoula, loginMother } from './client'
import { checkScreen, openMenu } from './screen'
import { expect, test } from './test'

const captures = 'design/captures/etape9'
test.use({ timezoneId: 'Europe/Paris', colorScheme: 'light' })
test.describe.configure({ mode: 'parallel', timeout: 180_000 })
test.beforeAll(() => mkdir(captures, { recursive: true }))

const DAY = 86_400_000, after = (ms: number) => new Date(Date.now() + ms)
/** Aucun de ces mots, sur aucun de ses écrans, pendant une pause. */
const HURTFUL = /bébé|semaine|module|grossesse|enceinte|naissance|accouche|maternité|félicit/i
const say = (words: string) => words.replace('{doula}', 'Awa')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function check(page: Page, name: string) {
  await checkScreen(page, `${captures}/${name}`)
  const size = page.viewportSize()!
  if (size.width < 1440) return
  await page.setViewportSize({ width: 768, height: 1024 })
  await checkScreen(page, `${captures}/${name}`)
  await page.setViewportSize(size)
}
const enter = async (page: Page, client: Client, path: string) => {
  await page.context().clearCookies()
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(path, { waitUntil: 'networkidle' })
}
/** Claire, suivie par Awa : dates, groupe, un rendez-vous et deux échéances à venir. */
async function claire() {
  const { client, user } = await loginMother()
  await db.user.update({ where: { id: user.id }, data: { firstName: 'Claire' } })
  await db.consent.create({ data: { userId: user.id, type: 'HEALTH_DATA', textVersion: 'test', grantedAt: new Date() } })
  await db.journey.create({ data: { userId: user.id, dueDate: new Date(after(50 * DAY).toISOString().slice(0, 10)) } })
  const { enrollment, offer, doulaId } = await giveProgram(user.id, { type: 'GROUP', firstSession: after(5 * DAY) })
  const proposal = await db.proposal.create({ data: { callDoulaId: doulaId, offerId: offer.id, priceCents: 14900, currency: 'EUR', includedAppointments: 5, accessMonths: 6, installmentCount: 3, status: 'ACCEPTED', expiresAt: after(DAY) } })
  const order = await db.order.create({ data: { proposalId: proposal.id, userId: user.id, offerId: offer.id, doulaId, totalCents: 14900, installmentCount: 3, currency: 'EUR', status: 'PARTIALLY_PAID', termsVersion: 'test', termsAcceptedAt: new Date(), payments: { create: [4968, 4966, 4966].map((amountCents, index) => ({ installmentNumber: index + 1, amountCents, currency: 'EUR', dueAt: after(index * 30 * DAY), status: index ? 'PENDING' as const : 'PAID' as const, paidAt: index ? null : new Date() })) } } })
  await db.enrollment.update({ where: { id: enrollment.id }, data: { includedAppointments: 5, orderId: order.id } })
  const startsAt = after(3 * DAY)
  await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId, startsAt, endsAt: new Date(startsAt.getTime() + 90 * 60_000), datedAt: after(-DAY) } })
  return { client, user, doulaId, saleId: proposal.id }
}

test('pause complète au clavier : deux gestes, un espace calme, les dates, puis la reprise', async ({ page }) => {
  const { client, user } = await claire()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await enter(page, client, '/espace')
  // Premier geste : le lien. Second geste : la confirmation.
  await openMenu(page)
  await page.getByRole('link', { name: fr.space.situation }).press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: text.ask.title })).toBeVisible()
  for (const line of [text.ask.messages, text.ask.payments, say(text.ask.doula), text.ask.group, text.ask.resume]) await expect(page.getByText(line)).toBeVisible()
  // Aucune raison, aucune question, aucune image
  await expect(page.locator('main textarea, main select, main input:not([type=checkbox]), img')).toHaveCount(0)
  expect(await page.locator('main').innerText()).not.toContain('?')
  expect(await page.locator('main').innerText()).not.toMatch(HURTFUL)
  await check(page, '01-ma-situation')
  await page.getByRole('checkbox').press('Space')
  await expect(page.getByRole('checkbox')).toBeChecked()
  await button(page, text.ask.confirm).press('Enter')

  await expect(page.getByRole('heading', { level: 1, name: text.home.title })).toBeVisible()
  expect((await db.journey.findUniqueOrThrow({ where: { userId: user.id } }))).toMatchObject({ contactWanted: false, pausedAt: expect.any(Date) })
  await expect(page.getByText(text.home.noWrite)).toBeVisible()
  const screens = ['/espace', '/espace/rendez-vous', '/espace/messages', '/espace/achats', '/espace/compte']
  for (const [index, path] of screens.entries()) {
    await page.goto(path, { waitUntil: 'networkidle' })
    await expect(page.locator('img'), path).toHaveCount(0)
    await expect(page.locator('a[href^="/espace/programme"]'), path).toHaveCount(0)
    expect((await page.locator('body').innerText()).match(HURTFUL)?.[0], path).toBeUndefined()
    await check(page, `0${index + 2}-pause${path.replaceAll('/', '-')}`)
  }
  await page.goto('/espace/programme/nourrir-bebe')
  await expect(page).toHaveURL(/\/espace$/)

  // Les lieux d'écoute : son pays ouvert, ce qui parle d'une perte fermé
  const france = listen.countries[0]!
  await expect(page.getByRole('link', { name: france.lines[0]!.number, exact: true }).first()).toBeVisible()
  const loss = page.locator('details.loss').first()
  await expect(loss.getByText(france.loss[0]!.number)).toBeHidden()
  await loss.locator('summary').press('Enter')
  await expect(loss.getByRole('link', { name: france.loss[0]!.number })).toHaveAttribute('href', `tel:${france.loss[0]!.tel}`)
  await check(page, '07-pause-ecoute')

  await button(page, text.home.allow).press('Enter')
  await expect(page.getByText(text.home.contactSaved)).toBeVisible()
  await button(page, text.home.datesErase).press('Enter')
  await expect(page.getByText(text.home.datesGone)).toBeVisible()
  expect(await db.journey.findUniqueOrThrow({ where: { userId: user.id } })).toMatchObject({ dueDate: null, contactWanted: true, pausedAt: expect.any(Date) })

  await button(page, text.home.resumeOpen).press('Enter')
  await expect(page.getByText(text.home.resumeWhat)).toBeFocused()
  await expect(page.getByText(text.home.resumePayments)).toBeVisible()
  await check(page, '08-reprendre')
  await button(page, text.home.resumeSubmit).press('Enter')
  // La fin d'accès repoussée est dite en toutes lettres. Ses dates viennent après, si elle veut
  await expect(page.getByRole('heading', { name: text.home.resumedTitle })).toBeVisible()
  await check(page, '08b-repris')
  await page.getByRole('link', { name: text.home.resumedNext }).press('Enter')
  await expect(page).toHaveURL(/\/espace\/compte\?ouvrir=dates$/)
  await expect(page.getByRole('heading', { name: fr.account.journey.title })).toBeVisible()
  // Accord et dates effacés : tout lui est demandé à nouveau, sans rien de rempli
  await page.locator('input[name=health]').check()
  await expect(page.getByLabel(fr.account.journey.dueDate)).toHaveValue('')
  await check(page, '09-dates-a-nouveau')
  expect(await db.journey.findUniqueOrThrow({ where: { userId: user.id } })).toMatchObject({ pausedAt: null, dueDate: null })
  expect(errors).toEqual([])
  await dropMails(user.email)
})

test('sa doula et l\'administrateur : prévenus, sans raison, et sans pouvoir lever la pause', async ({ page }) => {
  const { client, user, doulaId, saleId } = await claire()
  const known = await db.user.findUniqueOrThrow({ where: { id: doulaId } })
  await db.doulaCalendar.create({ data: { doulaId, readyAt: new Date() } })
  const doula = await loginDoula('DOULA', undefined, known), admin = await loginDoula('ADMIN')
  await client.send('POST', '/api/mother/pause', { contact: true })
  const access = await db.enrollment.findFirstOrThrow({ where: { userId: user.id } })

  await enter(page, doula.client, '/doula/mamans')
  await expect(page.getByText(fr.doula.clients.paused, { exact: true })).toBeVisible()
  await check(page, '10-doula-clientes')
  await page.goto(`/doula/mamans/${access.id}`, { waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: fr.doula.clients.pausedTitle })).toBeVisible()
  await expect(page.getByText(/Ne supposez pas ce qui s’est passé/)).toBeVisible()
  await expect(page.getByRole('button', { name: /repren/i })).toHaveCount(0)
  await check(page, '11-doula-cliente')
  await client.send('POST', '/api/mother/pause', { contact: false })
  await page.goto(`/doula/messages/${access.id}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.doula.clients.contactNo)).toBeVisible()
  await check(page, '12-doula-ne-pas-ecrire')
  await page.goto(`/doula/groupes/${access.cohortId}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.doula.clients.paused, { exact: true })).toBeVisible()

  await enter(page, admin.client, '/admin/ventes')
  await expect(page.getByText(fr.admin.sales.paused).first()).toBeVisible()
  await check(page, '13-admin-ventes')
  await page.goto(`/admin/ventes/${saleId}`, { waitUntil: 'networkidle' })
  await expect(page.getByText(fr.admin.sales.paused)).toBeVisible()
  await check(page, '14-admin-vente')
  await dropMails(user.email)
})

test('sans doula, sans groupe et sans paiement : la page ne dit que ce qui la concerne', async ({ page }) => {
  const { client, user } = await loginMother()
  await enter(page, client, '/espace/pause')
  await expect(page.getByText(text.ask.messages)).toBeVisible()
  for (const line of [text.ask.payments, text.ask.group]) await expect(page.getByText(line)).toHaveCount(0)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  await check(page, '15-ma-situation-seule')
  await button(page, text.ask.confirm).click()
  await expect(page.getByText(text.home.agendaNone)).toBeVisible()
  await check(page, '16-pause-seule')
  await dropMails(user.email)
})

test('le serveur ne répond pas : elle le sait, et rien n\'est présenté comme fait', async ({ page }) => {
  const { client, user } = await claire()
  await enter(page, client, '/espace/pause')
  await page.route('**/api/mother/pause', route => route.request().method() === 'POST' ? route.fulfill({ status: 503, json: {} }) : route.continue())
  await button(page, text.ask.confirm).click()
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
  await check(page, '17-ma-situation-panne')
  expect((await db.journey.findUniqueOrThrow({ where: { userId: user.id } })).pausedAt).toBeNull()
  await dropMails(user.email)
})
