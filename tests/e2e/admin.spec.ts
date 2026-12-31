import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { addDays, formatMoment, getLocalDay } from '../../shared/utils/zones'
import { createCallDoula, createOffer, createUser, db } from '../db/factories'
import { age, BASE, dropMails, forgetLastTotp, loginDoula, totpNow, unknownEmail } from './client'
import { test, waitMail } from './agenda'
import { checkScreen, openFromMenu } from './screen'
import { expect } from './test'

const captures = 'design/captures/admin'
test.use({ timezoneId: 'Europe/Paris' })
test.beforeAll(() => mkdir(captures, { recursive: true }))
test.describe.configure({ timeout: 90_000 })

const t = fr.admin, DAY = 86_400_000
const check = (page: Page, name: string) => checkScreen(page, `${captures}/${name}`)
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const row = (page: Page, text: string) => page.locator('.entry').filter({ hasText: text })
const saved = (page: Page, text: string) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()
const nameDoula = (id: string, firstName: string) => db.user.update({ where: { id }, data: { firstName } })
/** Un prénom à soi : d'autres tests ont créé d'autres doulas dans la même base. */
const unique = (name: string) => name + randomUUID().replace(/[^a-f]/g, '').slice(0, 6)

async function enter(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && errors.push(message.text()))
  const admin = await loginDoula('ADMIN')
  await page.context().addCookies([{ name: '__Host-session', value: admin.client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto('/admin', { waitUntil: 'networkidle' })
  return { ...admin, errors }
}
/** Les refus voulus par le test : code faux, vérification trop ancienne, conflit. */
const ofPage = (errors: string[]) => errors.filter(text => !/status of 40[139]/.test(text))
/** Par la navigation, comme une vraie personne : sur téléphone, une partie des pages est dans « Plus ». */
async function go(page: Page, path: string) {
  await openFromMenu(page, path)
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')
}
const book = (doulaId: string, startsAt: string | Date, firstName: string) => {
  const start = new Date(startsAt)
  return db.discoveryCall.create({ data: { doulaId, firstName, email: unknownEmail(), channel: 'PHONE', phone: '+33612345678', timezone: 'Europe/Paris', startsAt: start, endsAt: new Date(start.getTime() + 1_200_000) } })
}

test('appels et groupes : changer de doula, éviter un conflit, annuler', async ({ page, doula }) => {
  const [awa, noor] = [unique('Awa'), unique('Noor')]
  const other = await createCallDoula()
  await nameDoula(doula.id, awa)
  await nameDoula(other.id, noor)
  const slots = await doula.slots()
  const names = [unique('Nina'), unique('Zoé')]
  const [call, busy] = [await book(doula.id, slots[0]!, names[0]!), await book(other.id, slots[0]!, names[1]!)]
  const { errors } = await enter(page)
  await check(page, '01-accueil')

  await go(page, '/admin/appels')
  await page.getByLabel(t.doula, { exact: true }).selectOption(awa)
  await expect(page.locator('.entry')).toHaveCount(1)
  await expect(page.getByText('33612345678')).toHaveCount(0)
  // D'autres tests créent des doulas en même temps : de la vraie réponse, on garde seulement Noor, que le serveur dit prise
  await page.route('**/api/admin/calls/options?*', async (route) => {
    const response = await route.fetch(), { options } = await response.json() as { options: { id: string, fit: string }[] }
    const mine = options.filter(({ id }) => id === other.id)
    expect(mine).toMatchObject([{ fit: 'busy' }])
    await route.fulfill({ response, json: { options: mine } })
  }, { times: 1 })
  await row(page, names[0]!).getByRole('button').click()
  // Noor est prise à cette heure, et personne d'autre ne reçoit : la page le dit au lieu d'offrir une liste vide
  await expect(page.getByText(t.nobodyFree)).toBeVisible()
  await check(page, '02-appel')
  await db.discoveryCall.update({ where: { id: busy.id }, data: { status: 'CANCELLED' } })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByLabel(t.doula, { exact: true }).selectOption(awa)
  await row(page, names[0]!).getByRole('button').click()
  await page.getByLabel(t.calls.other).selectOption(noor)
  await button(page, t.handOver).click()
  await saved(page, t.calls.reassigned)
  expect(await db.discoveryCall.findUnique({ where: { id: call.id } })).toMatchObject({ doulaId: other.id, status: 'BOOKED' })
  expect((await waitMail(call.email, 'Votre appel est maintenu')).text).toContain(noor)

  await page.getByLabel(t.doula, { exact: true }).selectOption(noor)
  await row(page, names[0]!).getByRole('button').click()
  await button(page, fr.doula.calls.cancel).click()
  await button(page, t.calls.cancelSubmit).click()
  await saved(page, t.calls.cancelled)
  await waitMail(call.email, 'Appel annulé')

  await go(page, '/admin/journal')
  await expect(page.getByText(t.journal.with.replace('{name}', noor)).first()).toBeVisible()
  await expect(page.getByText(t.journal.to.replace('{name}', noor)).first()).toBeVisible()

  // Un groupe : la première date remplit les autres, et un appel déjà pris bloque la bonne séance
  await createOffer('GROUP')
  const first = addDays(getLocalDay(Date.parse(slots[0]!), 'Europe/Paris'), 7)
  const blocker = await book(other.id, new Date(Date.parse(`${addDays(first, 14)}T09:20:00Z`)), 'Lila')
  await go(page, '/admin/groupes')
  const group = unique('Groupe')
  await button(page, `${t.cohorts.open} : ${t.cohorts.new}`).click()
  await button(page, t.cohorts.create).click()
  await expect(page.getByLabel(t.cohorts.name)).toBeFocused()
  await page.getByLabel(t.cohorts.name).fill(group)
  await page.getByLabel(t.doula, { exact: true }).selectOption(noor)
  await page.getByLabel(t.cohorts.url).fill('https://visio.example.com/groupe')
  await page.getByLabel(t.cohorts.hour).first().selectOption('600')
  await page.getByLabel(t.cohorts.day).first().fill(first)
  await page.getByLabel(t.cohorts.day).first().blur()
  await expect(page.getByLabel(t.cohorts.day).nth(5)).toHaveValue(addDays(first, 35))
  // 10 h à Paris, 90 minutes : l'appel de 9 h 20 UTC tombe dans la troisième séance
  await db.discoveryCall.update({ where: { id: blocker.id }, data: { startsAt: new Date(Date.parse(`${addDays(first, 14)}T09:00:00Z`)), endsAt: new Date(Date.parse(`${addDays(first, 14)}T09:20:00Z`)) } })
  await button(page, t.cohorts.create).click()
  await expect(page.getByText(t.problem.session.replace('{n}', '3'))).toBeVisible()
  await check(page, '03-groupe-conflit')
  await db.discoveryCall.update({ where: { id: blocker.id }, data: { status: 'CANCELLED' } })
  await button(page, t.cohorts.create).click()
  await saved(page, t.cohorts.created)
  const cohort = await db.cohort.findFirstOrThrow({ where: { name: group }, include: { sessions: true } })
  expect([cohort.doulaId, cohort.sessions.length, cohort.capacity]).toEqual([other.id, 6, 12])
  await row(page, group).getByRole('button').click()
  await page.getByLabel(t.cohorts.capacity).selectOption('8')
  await button(page, fr.account.save).click()
  await saved(page, fr.account.saved)
  await expect(row(page, group)).toContainText('0 sur 8')
  await check(page, '04-groupes')
  expect(ofPage(errors)).toEqual([])
  for (const to of [call.email, doula.email, other.email]) await dropMails(to)
})

test('doulas : inviter, réinitialiser un téléphone perdu, arrêter un accès en confiant tout', async ({ page, doula }) => {
  const [awa, noor] = [unique('Awa'), unique('Noor')]
  await nameDoula(doula.id, awa)
  await db.twoFactor.create({ data: { userId: doula.id, encryptedSecret: 'v1.a.b.c', lastUsedStep: 0, recoverySalt: 'a'.repeat(22) } })
  const other = await createCallDoula()
  await nameDoula(other.id, noor)
  const [slot, next] = await doula.slots()
  const [nina, zoe, ines] = [unique('Nina'), unique('Zoé'), unique('Inès')]
  const [kept, dropped] = [await book(doula.id, slot!, nina), await book(doula.id, next!, zoe)]
  const mother = await createUser()
  await db.user.update({ where: { id: mother.id }, data: { firstName: ines } })
  const offer = await createOffer()
  const enrollment = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: doula.id, includedAppointments: 3, startsAt: new Date(), endsAt: new Date(Date.now() + 90 * DAY) } })
  const { errors, user, secret, client } = await enter(page)

  await go(page, '/admin/doulas')
  await button(page, `${t.doulas.inviteAction} : ${t.doulas.invite}`).click()
  await page.getByLabel(t.doulas.firstName).fill('Lou')
  await page.getByLabel(t.doulas.email).fill(mother.email)
  await button(page, t.doulas.inviteSubmit).click()
  await expect(page.getByText(t.problem.known)).toBeVisible()
  await expect(page.getByLabel(t.doulas.email)).toBeFocused()
  await check(page, '05-inviter')
  const email = unknownEmail()
  await page.getByLabel(t.doulas.email).fill(email)
  await button(page, t.doulas.inviteSubmit).click()
  await saved(page, t.doulas.invited)
  await waitMail(email, mails.invitation.subject)
  await check(page, '06-doulas')

  await page.getByRole('link', { name: awa }).click()
  await expect(page.getByRole('heading', { level: 1, name: awa })).toBeVisible()
  await check(page, '07-doula')
  await button(page, `${t.doulas.factorAction} : ${t.doulas.factor}`).click()
  await page.getByLabel(t.doulas.code).fill('000000')
  await button(page, t.doulas.factorSubmit).click()
  await expect(page.getByText(t.doulas.codeError)).toBeVisible()
  await forgetLastTotp(user.id)
  await page.getByLabel(t.doulas.code).fill(totpNow(secret))
  await button(page, t.doulas.factorSubmit).click()
  await saved(page, t.doulas.factorDone.replace('{name}', awa))
  expect(await db.twoFactor.count({ where: { userId: doula.id } })).toBe(0)
  await waitMail(doula.email, mails.notices.twoFactorReset.subject)

  await page.getByRole('link', { name: new RegExp(t.doulas.stop) }).click()
  await expect(page.getByRole('heading', { level: 1, name: t.stop.title.replace('{name}', awa) })).toBeVisible()
  // Une doula libre est déjà proposée pour chacun
  const forZoe = page.getByLabel(t.stop.callFor.replace('{name}', zoe))
  await expect(page.getByLabel(t.stop.callFor.replace('{name}', nina))).toHaveValue(other.id)
  // Une cliente peut aller chez toute doula installée, y compris celles des autres tests : on choisit Noor
  const forInes = page.getByLabel(t.stop.callFor.replace('{name}', ines))
  await expect(forInes).not.toHaveValue('')
  await forInes.selectOption(other.id)
  await forZoe.selectOption(t.stop.cancel)
  await expect(page.getByText(t.stop.cancelled.split(' | ')[1]!)).toBeVisible()
  await check(page, '08-arret')

  // Entre-temps, Noor prend un appel à la même heure : rien ne change, et l'écran le dit
  const clash = await book(other.id, slot!, 'Lila')
  await button(page, t.stop.submit.replace('{name}', awa)).click()
  await expect(page.getByText(t.problem.taken)).toBeVisible()
  expect((await db.user.findUniqueOrThrow({ where: { id: doula.id } })).staffStatus).toBe('ACTIVE')
  await db.discoveryCall.update({ where: { id: clash.id }, data: { status: 'CANCELLED' } })
  await page.reload({ waitUntil: 'networkidle' })
  await forZoe.selectOption(t.stop.cancel)
  await forInes.selectOption(other.id)

  // Dernière preuve trop ancienne : le code est redemandé, puis l'arrêt repart tout seul
  const { value } = (await page.context().cookies()).find(({ name }) => name === '__Host-session')!
  await age(value)
  await forgetLastTotp(user.id)
  await button(page, t.stop.submit.replace('{name}', awa)).click()
  await page.getByRole('dialog').getByLabel(fr.auth.verify.label).fill(totpNow(secret))
  await page.getByRole('dialog').getByRole('button', { name: fr.account.check.submit }).click()
  await expect(page.getByText(t.doulas.statuses.DISABLED)).toBeVisible()
  await check(page, '09-arretee')
  expect(await db.discoveryCall.findUnique({ where: { id: kept.id } })).toMatchObject({ doulaId: other.id, status: 'BOOKED' })
  expect(await db.discoveryCall.findUnique({ where: { id: dropped.id } })).toMatchObject({ status: 'CANCELLED' })
  expect(await db.enrollment.findUnique({ where: { id: enrollment.id } })).toMatchObject({ doulaId: other.id })
  // Aucun prénom de doula dans un e-mail
  expect((await waitMail(mother.email, mails.doulaChanged.subject)).text).not.toMatch(new RegExp(`${noor}|${awa}`))
  await waitMail(dropped.email, 'Appel annulé')
  expect(ofPage(errors)).toEqual([])
  expect(client.session).toBeTruthy()
  for (const to of [email, mother.email, doula.email, other.email, kept.email, dropped.email]) await dropMails(to)
})

test('offres, réglages, journal et compte', async ({ page, doula }) => {
  expect(doula.id).toBeTruthy()
  const name = unique('Solo')
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents: 49000, includedAppointments: 5, translations: { create: { locale: 'FR', name, description: '' } } } })
  const { errors } = await enter(page)

  await go(page, '/admin/offres')
  await row(page, name).getByRole('button').click()
  await page.getByLabel(t.offers.price.replace('{currency}', 'EUR')).fill('douze')
  await button(page, fr.account.save).click()
  await expect(page.getByText(t.offers.priceError)).toBeVisible()
  await check(page, '10-offre')
  await page.getByLabel(t.offers.price.replace('{currency}', 'EUR')).fill('529,50')
  await button(page, fr.account.save).click()
  await saved(page, fr.account.saved)
  await expect(row(page, name)).toContainText(/529,50\s€, 5 rendez-vous/)
  expect((await db.offer.findUniqueOrThrow({ where: { id: offer.id } })).priceCents).toBe(52950)

  await go(page, '/admin/reglages')
  await check(page, '11-reglages')
  await button(page, `${fr.account.edit} : ${t.settings.retention}`).click()
  await page.getByLabel(t.settings.reviewedBy).fill('Me Durand')
  await button(page, fr.account.save).click()
  await expect(page.getByText(t.settings.reviewError)).toBeVisible()
  await expect(page.getByLabel(t.settings.reviewedBy)).toBeFocused()
  await check(page, '12-conservation')
  // Un nom et une date ne suffisent pas : l'effacement s'active à part, avec le nombre d'appels
  await page.getByLabel(t.settings.reviewedOn).fill('2026-01-01')
  await page.getByLabel(t.settings.retentionDays).fill('3000')
  await button(page, fr.account.save).click()
  await saved(page, fr.account.saved)
  await expect(page.getByText(t.settings.purgeOff, { exact: true }).first()).toBeVisible()
  await button(page, `${t.settings.purgeStart} : ${t.settings.purge}`).click()
  await expect(page.locator('.count')).toHaveText(t.settings.purgeCount.split(' | ')[0]!)
  await check(page, '12-effacement')
  await button(page, t.settings.purgeConfirm.split(' | ')[0]!).click()
  await saved(page, t.settings.purgeStarted)
  expect((await db.setting.findUniqueOrThrow({ where: { id: 1 } })).retentionEnabledAt).not.toBeNull()
  await button(page, `${t.settings.purgeStop} : ${t.settings.purge}`).click()
  await button(page, t.settings.purgeStopConfirm).click()
  await saved(page, t.settings.purgeStopped)
  await db.setting.update({ where: { id: 1 }, data: { callRetentionDays: null, retentionReviewedBy: null, retentionReviewedOn: null } })
  // L'adresse choisie ici arrive sur le site public
  await button(page, `${fr.account.edit} : ${t.settings.contact}`).click()
  await page.getByLabel(t.settings.contactLabel).fill('bonjour@example.com')
  await button(page, fr.account.save).click()
  await saved(page, fr.account.saved)
  expect(await (await page.request.get('/mentions-legales')).text()).toContain('mailto:bonjour@example.com')
  await button(page, `${fr.account.edit} : ${t.settings.contact}`).click()
  await page.getByLabel(t.settings.contactLabel).fill('')
  await button(page, fr.account.save).click()
  await expect(page.getByText('bonjour@example.com')).toHaveCount(0)

  await go(page, '/admin/journal')
  await expect(page.getByText(t.journal.actions.offer_updated.replace('{target}', name))).toBeVisible()
  await expect(page.getByText('Prix : 490,00, puis 529,50.').first()).toBeVisible()
  await expect(page.getByText(t.journal.fields.contact).first()).toBeVisible()
  await expect(page.getByText('bonjour@example.com')).toHaveCount(0)
  await check(page, '13-journal')

  await go(page, '/admin/compte')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([fr.account.profile.title, fr.account.security.title])
  for (const path of ['/doula', '/espace']) expect((await page.request.get(path)).status()).toBe(404)
  expect(ofPage(errors)).toEqual([])
})

test('au clavier : naviguer, filtrer et annuler un appel', async ({ page, doula, browserName }) => {
  const nina = unique('Nina')
  const [slot] = await doula.slots()
  const call = await book(doula.id, slot!, nina)
  await nameDoula(doula.id, unique('Awa'))
  await enter(page)
  // Safari ne va aux liens avec Tab que si on l'a réglé ; Option+Tab marche toujours
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
  const reach = async (name: string | RegExp, role: 'link' | 'button') => {
    const target = page.getByRole(role, { name, exact: true }).filter({ visible: true }).first()
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate(e => e === document.activeElement)) return
      await page.keyboard.press(tab)
    }
    throw new Error(`Inaccessible au clavier : ${String(name)}`)
  }
  // Sur téléphone, le menu entier est dans « Plus » ; sur ordinateur, à gauche
  if (page.viewportSize()!.width < 768) {
    await reach(fr.space.more, 'button')
    await page.keyboard.press('Enter')
    await expect(page.locator('.sheet').getByRole('link', { name: fr.space.search })).toBeFocused()
    await expect(page.locator('.sheet').getByRole('link', { name: fr.space.journal })).toBeVisible()
    await check(page, '14-plus')
    await page.keyboard.press('Escape')
    await expect(button(page, fr.space.more)).toBeFocused()
    await page.keyboard.press('Enter')
  }
  await reach(fr.space.calls, 'link')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1, name: t.calls.title })).toBeVisible()
  const when = formatMoment(call.startsAt.getTime(), 'Europe/Paris')
  await page.getByLabel(t.doula, { exact: true }).selectOption(doula.id)
  await expect(page.locator('.entry')).toHaveCount(1)
  await reach(`${t.calls.change} : ${when}`, 'button')
  await page.keyboard.press('Enter')
  await reach(fr.doula.calls.cancel, 'button')
  await page.keyboard.press('Enter')
  await reach(t.calls.cancelSubmit, 'button')
  await page.keyboard.press('Enter')
  await saved(page, t.calls.cancelled)
  expect((await db.discoveryCall.findUniqueOrThrow({ where: { id: call.id } })).status).toBe('CANCELLED')
  await waitMail(call.email, 'Appel annulé')
  for (const to of [call.email, doula.email]) await dropMails(to)
})
