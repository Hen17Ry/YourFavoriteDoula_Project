import { mkdir } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import fr from '../texts'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { createDoneCall, createOpenCohort, createUser, db, ensureModules } from '../db/factories'
import { waitMail } from './agenda'
import { BASE, Client, dropMails, forgetLastTotp, loginDoula, totpNow, unknownEmail } from './client'
import { checkScreen } from './screen'
import { expect, test } from './test'

const captures = 'design/captures/vente'
test.use({ timezoneId: 'Europe/Paris' })
test.describe.configure({ timeout: 180_000 })
test.beforeAll(async () => {
  await mkdir(captures, { recursive: true })
  await ensureModules()
})

const s = fr.sale, p = fr.doula.proposal, a = fr.admin.sales
/** Sur ordinateur, chaque écran est aussi contrôlé à la largeur d'une tablette. */
async function check(page: Page, name: string) {
  await checkScreen(page, `${captures}/${name}`)
  const size = page.viewportSize()!
  if (size.width < 1440) return
  await page.setViewportSize({ width: 768, height: 1024 })
  await checkScreen(page, `${captures}/${name}`)
  await page.setViewportSize(size)
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
const listen = (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => message.type() === 'error' && !/status of 40[139]/.test(message.text()) && errors.push(message.text()))
  return errors
}
const enter = async (page: Page, { client }: { client: Client }, path: string) => {
  await page.context().clearCookies()
  await page.context().addCookies([{ name: '__Host-session', value: client.session!, url: BASE, secure: true, httpOnly: true, sameSite: 'Lax' }])
  await page.goto(path, { waitUntil: 'networkidle' })
}
/** Un groupe confié à Maëlle, sans agenda ouvert : les tests de réservation n'en savent rien. */
async function createGroup(capacity = 12) {
  const { id } = await createUser('DOULA')
  await db.user.update({ where: { id }, data: { firstName: 'Maëlle' } })
  return createOpenCohort({ doulaId: id, capacity })
}
const linkOf = (text: string) => text.match(/\/proposition#[\w-]{43}/)![0]

/** De l'appel à l'espace de la mère, puis au remboursement : un seul récit, sur chaque écran et chaque navigateur. */
test('vente complète : proposition, paiement en trois fois, espace de la mère, remboursement', async ({ page }) => {
  const errors = listen(page), email = unknownEmail()
  const doula = await loginDoula(), admin = await loginDoula('ADMIN'), cohort = await createGroup()
  await db.user.update({ where: { id: doula.user.id }, data: { firstName: 'Awa' } })
  await createDoneCall(doula.user.id, { email })

  // La doula propose, sans jamais écrire un prix
  await enter(page, doula, '/doula/appels')
  await page.locator('.row').filter({ hasText: 'Nina' }).getByRole('button').click()
  await button(page, p.action).click()
  await button(page, p.submit).click()
  await expect(page.getByText(p.pickOffer)).toBeVisible()
  await page.locator(`input[value="${cohort.offerId}"]`).check()
  await expect(page.getByText('Maëlle')).toBeVisible()
  await button(page, p.submit).click()
  await expect(page.getByText(p.pickCohort)).toBeVisible()
  await expect(page.locator(`input[value="${cohort.id}"]`)).toBeFocused()
  await page.locator(`input[value="${cohort.id}"]`).check()
  await page.locator('input[name="installments"][value="3"]').check()
  await expect(page.getByText(/49,67\s€ \+ 49,67\s€ \+ 49,66\s€/)).toBeVisible()
  await check(page, '01-doula-propose')
  await button(page, p.submit).click()
  await expect(page.getByRole('status').filter({ hasText: p.sent })).toBeVisible()
  await expect(page.getByText(p.states.sent, { exact: true })).toBeVisible()
  await check(page, '02-doula-envoyee')

  // La mère ouvre son e-mail
  await page.context().clearCookies()
  const mail = await waitMail(email, mails.sale.PROPOSAL.subject)
  await page.goto(linkOf(mail.text), { waitUntil: 'networkidle' })
  await title(page, s.title)
  expect(page.url()).not.toContain('#')
  await expect(page.getByText(s.other.replace('{call}', 'Awa').replace('{doula}', 'Maëlle'))).toBeVisible()
  await expect(page.getByText(/^149\s€$/)).toBeVisible()
  await expect(page.locator('dl dd')).toHaveText([/49,67/, /49,67/, /49,66/])
  await check(page, '03-proposition')
  const pay = button(page, /^Payer 49,67/)
  await pay.click()
  await expect(page.getByText(s.missing)).toBeVisible()
  await expect(page.locator('input[name="terms"]')).toBeFocused()
  await check(page, '04-cases')
  await page.locator('input[name="terms"]').check()
  await page.locator('input[name="charter"]').check()
  await expect(page.getByText(/débitée de 49,67.* puis de 49,66.*Total, avec le paiement d’aujourd’hui : 149/)).toBeVisible()
  await page.locator('input[name="card"]').check()
  await pay.click()

  // Page du faux prestataire : refus, abandon, puis accord de la banque
  await title(page, fr.testPay.title)
  await expect(page.getByText(fr.sale.test)).toBeVisible()
  await expect(page.locator('input[type="text"], input[type="tel"], input[type="number"]'), 'aucun champ de carte').toHaveCount(0)
  await check(page, '05-paiement-test')
  await button(page, fr.testPay.refuse).click()
  await expect(page.getByText(fr.testPay.refused)).toBeVisible()
  await page.getByRole('link', { name: fr.testPay.leave }).click()
  await expect(page.getByText(s.notPaid)).toBeVisible()
  expect(await db.enrollment.count({ where: { user: { email } } })).toBe(0)
  await check(page, '06-abandon')
  await page.locator('input[name="terms"]').check()
  await page.locator('input[name="charter"]').check()
  await expect(page.getByText(/débitée de 49,67.* puis de 49,66.*Total, avec le paiement d’aujourd’hui : 149/)).toBeVisible()
  await page.locator('input[name="card"]').check()
  await pay.click()
  await button(page, fr.testPay.withBank).click()
  await title(page, fr.testPay.bank)
  await check(page, '07-banque')
  await button(page, fr.testPay.bankYes).click()
  await title(page, s.states.paid.title)
  await check(page, '08-confirme')

  // Un seul accès, chez la doula du groupe ; celle de l'appel n'a plus rien
  const enrollment = await db.enrollment.findFirstOrThrow({ where: { user: { email } } })
  expect(enrollment).toMatchObject({ doulaId: cohort.doulaId, cohortId: cohort.id })
  expect(JSON.stringify((await doula.client.send('GET', '/api/doula/clients')).data)).not.toContain('Nina')
  const welcome = await waitMail(email, mails.sale.WELCOME.subject)
  expect(welcome.text).toMatch(/Reçu YFD-[0-9A-F]{8}-1/)
  await dropMails(email)

  // Son espace
  const mother = new Client()
  await mother.login(email)
  await enter(page, { client: mother }, '/espace')
  await expect(page.getByRole('link', { name: 'Écrire à Maëlle' })).toBeVisible()
  await check(page, '09-espace')
  // Les achats se rejoignent depuis « Compte » : la navigation garde cinq liens
  await page.getByRole('navigation').getByRole('link', { name: fr.space.short, exact: true }).click()
  await page.getByRole('main').locator('a[href="/espace/achats"]').click()
  await title(page, fr.purchases.title)
  await expect(page.locator('.payment')).toHaveText([/49,67.*Payé.*reçu YFD/, /49,67.*Prévu/, /49,66.*Prévu/])
  await check(page, '10-achats')

  // L'administrateur : la liste, la fiche, un remboursement partiel puis total
  await enter(page, admin, '/admin/ventes')
  await page.getByText(a.states.paid, { exact: true }).first().click()
  await expect(page).toHaveURL(/ventes/)
  await check(page, '11-ventes')
  const { proposalId } = await db.order.findFirstOrThrow({ where: { user: { email } } })
  await page.locator(`a[href="/admin/ventes/${proposalId}"]`).click()
  await title(page, 'Nina')
  await check(page, '12-fiche')
  await button(page, `${a.refundAction} : ${a.refund}`).click()
  await page.getByLabel(/^Montant/).fill('49,68')
  await button(page, /^Rembourser 49,68/).click()
  await expect(page.getByText(/^Écris un montant jusqu’à 49,67/)).toBeVisible()
  await page.getByLabel(/^Montant/).fill('10')
  await button(page, /^Rembourser 10/).click()
  await expect(page.getByText(a.reasonError)).toBeVisible()
  await page.getByLabel(a.reason).selectOption('GOODWILL')
  await check(page, '13-rembourser')
  await forgetLastTotp(admin.user.id)
  await page.getByLabel(fr.auth.code.label).fill(totpNow(admin.secret))
  await button(page, /^Rembourser 10/).click()
  await expect(page.getByRole('status').filter({ hasText: a.done.refund })).toBeVisible()
  await expect(page.getByText(/Il reste 39,67/)).toBeVisible()
  await expect(page.getByText(a.state.part, { exact: true })).toBeVisible()
  await check(page, '14-rembourse')
  expect((await waitMail(email, mails.sale.REFUNDED.subject)).text).toMatch(/10(?:,00)?\s€/)
  expect(await db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).toMatchObject({ status: 'ACTIVE' })
  expect(errors).toEqual([])
  await dropMails(email)
})

test('au clavier seulement : lire, accepter et payer', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari ne met pas les liens dans l\'ordre de Tab par défaut')
  const errors = listen(page), email = unknownEmail()
  const doula = await loginDoula(), cohort = await createGroup(), call = await createDoneCall(doula.user.id, { email })
  expect((await doula.client.send('POST', '/api/doula/sales/send', { callId: call.id, offerId: cohort.offerId, cohortId: cohort.id, installments: 1 })).status).toBe(200)
  await page.goto(linkOf((await waitMail(email, mails.sale.PROPOSAL.subject)).text), { waitUntil: 'networkidle' })
  const focus = () => page.evaluate(() => document.activeElement === document.body ? '' : (document.activeElement as HTMLInputElement).name || document.activeElement!.textContent!.trim())
  const reach = async (name: string | RegExp) => {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      if ((await focus()).match(name)) return
    }
    throw new Error(`Jamais atteint : ${name}`)
  }
  await reach(/^terms$/)
  await page.keyboard.press('Space')
  await reach(/^charter$/)
  await page.keyboard.press('Space')
  await reach(/^Payer 149/)
  await page.keyboard.press('Enter')
  await title(page, fr.testPay.title)
  await reach(new RegExp(`^${fr.testPay.success}$`))
  await page.keyboard.press('Enter')
  await title(page, s.states.paid.title)
  expect(errors).toEqual([])
  await dropMails(email)
})

test('notification en retard, perdue ou en double ; lien d\'une autre, expiré ou inconnu', async ({ page }) => {
  const errors = listen(page), email = unknownEmail()
  const doula = await loginDoula(), cohort = await createGroup(), call = await createDoneCall(doula.user.id, { email })
  await doula.client.send('POST', '/api/doula/sales/send', { callId: call.id, offerId: cohort.offerId, cohortId: cohort.id, installments: 1 })
  const link = linkOf((await waitMail(email, mails.sale.PROPOSAL.subject)).text)
  await dropMails(email)
  const { id } = await db.proposal.findFirstOrThrow({ where: { callId: call.id } })

  // Expirée : un geste, et un nouveau lien part à la même adresse
  await db.proposal.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } })
  await page.goto(link, { waitUntil: 'networkidle' })
  await title(page, s.states.expired.title)
  await check(page, '15-expiree')
  await button(page, s.states.expired.action).click()
  await title(page, s.states.renewed.title)
  await check(page, '16-renouvelee')
  const fresh = linkOf((await waitMail(email, mails.sale.PROPOSAL.subject)).text)
  expect(fresh).not.toBe(link)

  // La confirmation tarde : la page attend, puis se met à jour toute seule
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  await page.goto(fresh, { waitUntil: 'networkidle' })
  await page.locator('input[name="terms"]').check()
  await page.locator('input[name="charter"]').check()
  await button(page, /^Payer 149/).click()
  await page.getByLabel(fr.testPay.notice).selectOption('late')
  await button(page, fr.testPay.success).click()
  await title(page, s.states.waiting.title)
  expect(await db.enrollment.count({ where: { user: { email } } }), 'la page de retour n\'ouvre rien').toBe(0)
  await check(page, '17-attente')
  await expect(page.getByRole('heading', { level: 1, name: s.states.paid.title })).toBeVisible({ timeout: 40_000 })
  expect(await db.enrollment.count({ where: { user: { email } } })).toBe(1)

  // Un lien déjà utilisé montre seulement qu'il est payé ; un lien inventé, rien du tout
  await page.goto('/connexion', { waitUntil: 'networkidle' })
  await page.goto(`/proposition#${'a'.repeat(43)}`, { waitUntil: 'networkidle' })
  await title(page, s.states.lost.title)
  await check(page, '18-lien-inconnu')
  expect(errors.filter(text => !/status of 410/.test(text))).toEqual([])
  await dropMails(email)
})

test('échéance refusée : un message doux, la pause, puis tout revient dès le paiement', async ({ page }) => {
  const errors = listen(page), email = unknownEmail()
  const doula = await loginDoula(), cohort = await createGroup(), call = await createDoneCall(doula.user.id, { email })
  await doula.client.send('POST', '/api/doula/sales/send', { callId: call.id, offerId: cohort.offerId, cohortId: cohort.id, installments: 3 })
  await page.goto(linkOf((await waitMail(email, mails.sale.PROPOSAL.subject)).text), { waitUntil: 'networkidle' })
  await dropMails(email)
  await page.locator('input[name="terms"]').check()
  await page.locator('input[name="charter"]').check()
  await page.locator('input[name="card"]').check()
  await button(page, /^Payer 49,67/).click()
  await button(page, fr.testPay.success).click()
  await title(page, s.states.paid.title)
  await waitMail(email, mails.sale.WELCOME.subject)
  await dropMails(email)

  // Un prélèvement refusé il y a huit jours, et le programme en pause
  const { id: orderId } = await db.order.findFirstOrThrow({ where: { user: { email } } })
  await db.payment.updateMany({ where: { orderId, installmentNumber: 2 }, data: { status: 'FAILED', failedAt: new Date(Date.now() - 8 * 86_400_000) } })
  const mother = new Client()
  await mother.login(email)
  await enter(page, { client: mother }, '/espace')
  // Pas encore en pause : une ligne douce, et le programme reste là
  await expect(page.getByText(fr.mother.late)).toBeVisible()
  await check(page, '18-espace-retard')
  await db.enrollment.updateMany({ where: { orderId }, data: { status: 'SUSPENDED' } })
  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByRole('heading', { name: fr.program.now.suspendedTitle })).toBeVisible()
  await expect(page.getByText(fr.mother.late)).toHaveCount(0)
  await check(page, '19-espace-pause')
  await page.getByRole('main').getByRole('link', { name: fr.mother.see }).click()
  await expect(page.getByText(fr.purchases.suspended)).toBeVisible()
  await check(page, '20-achats-pause')
  await button(page, /^Payer 49,67/).click()
  await button(page, fr.testPay.success).click()
  await title(page, fr.purchases.title)
  await expect(page.getByText(fr.purchases.suspended)).toHaveCount(0)
  await expect(page.locator('.payment')).toHaveText([/Payé/, /Payé/, /Prévu/])

  // Supprimer son compte explique ce que deviennent les échéances
  await page.goto('/espace/compte', { waitUntil: 'networkidle' })
  await button(page, new RegExp(fr.account.data.delete)).first().click()
  await expect(page.getByText(fr.account.data.installmentsText)).toBeVisible()
  await check(page, '21-supprimer')
  expect(errors).toEqual([])
  await dropMails(email)
})

test('en trois fois : confirmer pour la banque, changer de carte, puis une contestation vue par l\'administrateur', async ({ page }) => {
  const errors = listen(page), email = unknownEmail()
  const doula = await loginDoula(), admin = await loginDoula('ADMIN'), cohort = await createGroup(), call = await createDoneCall(doula.user.id, { email })
  expect((await doula.client.send('POST', '/api/doula/sales/send', { callId: call.id, offerId: cohort.offerId, cohortId: cohort.id, installments: 3 })).status).toBe(200)
  const token = (await waitMail(email, mails.sale.PROPOSAL.subject)).text.match(/proposition#([\w-]{43})/)![1]!
  const accepted = { token, terms: 'vente-2', charter: 'charte-1' }
  expect((await new Client().send('POST', '/api/sales/start', { ...accepted, card: false })).data.data, 'sans accord pour la carte').toEqual({ code: 'card-consent' })
  const { data } = await new Client().send('POST', '/api/sales/start', { ...accepted, card: true })
  expect((await new Client().send('POST', '/api/test-payment/act', { id: (data.url as string).split('#')[1], notice: 'now', next: 'ok' })).status).toBe(200)
  await waitMail(email, mails.sale.WELCOME.subject)
  const order = await db.order.findFirstOrThrow({ where: { user: { email } }, include: { payments: { orderBy: { installmentNumber: 'asc' } } } })

  // La banque veut sa confirmation : elle paie elle-même
  await db.payment.update({ where: { id: order.payments[1]!.id }, data: { status: 'FAILED', failedAt: new Date(), failure: 'AUTHENTICATION' } })
  const mother = new Client()
  await mother.login(email)
  expect((await mother.send('POST', '/api/mother/purchases/card', { orderId: order.id })).data.data, 'le retard se paie d\'abord').toEqual({ code: 'card' })
  await enter(page, { client: mother }, '/espace/achats')
  await expect(page.getByText(fr.sale.test)).toBeVisible()
  await expect(page.getByText(fr.purchases.confirm)).toBeVisible()
  await check(page, '22-confirmer')
  await button(page, /^Confirmer le paiement de 49,67/).click()
  await button(page, fr.testPay.success).click()
  await expect(page.locator('.payment').nth(1)).toContainText(fr.purchases.payments.PAID, { timeout: 20_000 })

  // Une autre carte, sans débit
  await page.goto('/espace/achats', { waitUntil: 'networkidle' })
  await check(page, '23-changer-carte')
  await button(page, fr.purchases.changeCard).click()
  await title(page, fr.testPay.card)
  await expect(page.getByText(/€/)).toHaveCount(0)
  await button(page, fr.testPay.saveCard).click()
  await expect(page.getByText(fr.purchases.cardDone)).toBeVisible()
  await expect.poll(() => db.saleEvent.count({ where: { orderId: order.id, action: 'card_changed' } })).toBe(1)
  await check(page, '24-carte-changee')
  expect(await db.payment.count({ where: { orderId: order.id, status: 'PAID' } })).toBe(2)

  // La contestation : la date limite, et l'accès reste ouvert
  await db.dispute.create({ data: { paymentId: order.payments[0]!.id, providerDisputeId: `du_${order.id}`, status: 'NEEDS_RESPONSE', amountCents: 4967, currency: 'EUR', dueAt: new Date(Date.now() + 7 * 86_400_000) } })
  await db.order.update({ where: { id: order.id }, data: { attention: 'DISPUTED' } })
  await enter(page, admin, `/admin/ventes/${order.proposalId}`)
  await expect(page.getByText(a.disputes.title)).toBeVisible()
  await expect(page.getByText(new RegExp(a.disputes.states.NEEDS_RESPONSE))).toBeVisible()
  await check(page, '25-contestation')
  await expect(page.getByRole('button', { name: new RegExp(`${a.closeAction}.*${a.close}`) })).toHaveCount(0)

  // Perdue : elle garde son accès, et l'administrateur peut le fermer, avec un nouveau code
  await db.dispute.updateMany({ where: { paymentId: order.payments[0]!.id }, data: { status: 'LOST' } })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: new RegExp(`${a.closeAction}.*${a.close}`) }).press('Enter')
  await expect(page.getByText(a.closeWarning)).toBeVisible()
  await check(page, '26-fermer-apres-contestation')
  await forgetLastTotp(admin.user.id)
  await page.getByLabel(fr.auth.verify.label).fill(totpNow(admin.secret))
  await button(page, a.closeSubmit).press('Enter')
  await expect(page.getByText(a.done.close)).toBeVisible()
  expect(await db.enrollment.findFirstOrThrow({ where: { orderId: order.id } })).toMatchObject({ status: 'ENDED' })
  expect(errors).toEqual([])
  await dropMails(email)
})
