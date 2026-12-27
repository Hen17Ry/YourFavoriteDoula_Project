import { listTasks } from '../../server/utils/contents/tasks'
import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { readOverview } from '../../server/utils/admin'
import { applyPayment, refreshAttempt, startInstallment, startProposal } from '../../server/utils/checkout'
import { countTaken } from '../../server/utils/cohort-places'
import { randomToken } from '../../server/utils/crypto'
import { reassignClient } from '../../server/utils/departure'
import { buildExport } from '../../server/utils/export'
import { runSales } from '../../server/utils/installments'
import { handleEvent, noteNotification } from '../../server/utils/payment-events'
import type { PaymentProvider } from '../../server/utils/payments/provider'
import { createSimulated, payPage } from '../../server/utils/payments/simulated'
import type { NextCharge } from '../../server/utils/payments/simulated'
import { cancelProposal, listCallProposals, listProposable, MAX_PROPOSALS, readProposal, renewProposal, sendProposal } from '../../server/utils/proposals'
import { openModule } from '../../server/utils/program'
import { requestRefund, sendRefund } from '../../server/utils/refunds'
import { exportSales, listSales, readPurchases, readSale } from '../../server/utils/sales'
import { handOverCohort } from '../../server/utils/cohorts'
import { createCallDoula, createDoneCall, createOpenCohort, createSoloOffer, createUser, db, disconnect, ensureModules, redis } from './factories'

afterAll(disconnect)

const SITE = 'http://localhost:3000', DAY = 86_400_000, MINUTE = 60_000
const VERSIONS = { terms: 'vente-2', charter: 'charte-1', card: true }
const provider = createSimulated(redis, { APP_URL: SITE, AUTH_KEY: Buffer.alloc(32, 9).toString('base64') })
const later = (ms: number) => new Date(Date.now() + ms)

type Cohort = Awaited<ReturnType<typeof createOpenCohort>>
/** Une proposition envoyée, individuelle ou de groupe. */
async function propose({ cohort, installments = 1, email, now = new Date(), userId, price }: { cohort?: Cohort, installments?: 1 | 3, email?: string, now?: Date, userId?: string, price?: number } = {}) {
  const doula = await createCallDoula()
  const call = await createDoneCall(doula.id, { email, userId })
  const offerId = cohort?.offerId ?? (await createSoloOffer(price)).id
  expect(await sendProposal(db, doula.id, { callId: call.id, offerId, cohortId: cohort?.id ?? null, installments }, now)).toBe('sent')
  const { id } = await db.proposal.findFirstOrThrow({ where: { callId: call.id, status: 'SENT' } })
  return { id, doula, call, offerId }
}
async function open(id: string, now = new Date()) {
  const result = await startProposal(db, provider, id, VERSIONS, SITE, now)
  if (result.status !== 'open') throw new Error(result.status)
  return result.url.split('#')[1]!
}
const notify = async (providerId: string, id = randomUUID(), now = new Date(), from: PaymentProvider = provider) => {
  await noteNotification(db, { id, type: 'payment.updated', subject: `payment:${providerId}` }, now)
  return handleEvent(db, from, id, now)
}
const getOrder = (proposalId: string) => db.order.findFirstOrThrow({ where: { proposalId }, orderBy: { createdAt: 'desc' }, include: { payments: { orderBy: { installmentNumber: 'asc' }, include: { attempts: true } }, enrollment: true } })
async function buy(options: Parameters<typeof propose>[0] & { next?: NextCharge } = {}) {
  const sale = await propose(options)
  const page = await open(sale.id, options.now)
  await payPage(redis, page, { next: options.next })
  expect(await notify(page, randomUUID(), options.now)).toBe('done')
  const order = await getOrder(sale.id)
  return { ...sale, page, order, userId: order.userId! }
}
const countNotices = (orderId: string, kind: 'WELCOME' | 'RECEIPT' | 'INSTALLMENT_SOON' | 'INSTALLMENT_FAILED' | 'REMINDER_ONE' | 'REMINDER_TWO' | 'SUSPENDED' | 'REFUNDED' | 'PROBLEM') => db.saleNotice.count({ where: { orderId, kind } })
const access = async (orderId: string) => (await db.enrollment.findUniqueOrThrow({ where: { orderId } })).status

describe('proposition', () => {
  it('seulement après son propre appel, noté « fait », et une seule fois', async () => {
    const [a, b] = [await createCallDoula(), await createCallDoula()], offer = await createSoloOffer()
    const call = await createDoneCall(a.id), choice = { callId: call.id, offerId: offer.id, cohortId: null, installments: 1 as const }
    expect(await sendProposal(db, b.id, choice)).toBe('unknown')
    expect(await sendProposal(db, a.id, { ...choice, callId: randomUUID() })).toBe('unknown')
    await db.discoveryCall.update({ where: { id: call.id }, data: { status: 'BOOKED' } })
    expect(await sendProposal(db, a.id, choice)).toBe('not-done')
    await db.discoveryCall.update({ where: { id: call.id }, data: { status: 'COMPLETED' } })
    expect((await Promise.all([1, 2, 3].map(() => sendProposal(db, a.id, choice)))).sort()).toEqual(['already', 'already', 'sent'])
    expect(await listCallProposals(db, a.id, [call.id])).toEqual({ [call.id]: 'sent' })
    expect(await listCallProposals(db, b.id, [call.id])).toEqual({})
  })

  it('offre fermée, groupe d\'une autre offre, groupe complet, adresse de l\'équipe : refusé', async () => {
    const doula = await createCallDoula(), solo = await createSoloOffer(), cohort = await createOpenCohort({ capacity: 1 }), team = await createUser('DOULA')
    const call = await createDoneCall(doula.id)
    const send = (choice: object) => sendProposal(db, doula.id, { callId: call.id, offerId: solo.id, cohortId: null, installments: 1, ...choice })
    expect(await send({ cohortId: cohort.id })).toBe('offer')
    expect(await send({ offerId: cohort.offerId })).toBe('offer')
    await db.offer.update({ where: { id: solo.id }, data: { isActive: false } })
    expect(await send({})).toBe('offer')
    await buy({ cohort })
    expect(await send({ offerId: cohort.offerId, cohortId: cohort.id })).toBe('cohort-full')
    await db.offer.update({ where: { id: solo.id }, data: { isActive: true } })
    const staff = await createDoneCall(doula.id, { email: team.email })
    expect(await sendProposal(db, doula.id, { callId: staff.id, offerId: solo.id, cohortId: null, installments: 1 })).toBe('address')
  })

  it('un compte de doula volé n\'écrit pas à beaucoup de monde', async () => {
    const doula = await createCallDoula(), offer = await createSoloOffer()
    for (let i = 0; i <= MAX_PROPOSALS; i++) {
      const call = await createDoneCall(doula.id)
      expect(await sendProposal(db, doula.id, { callId: call.id, offerId: offer.id, cohortId: null, installments: 1 })).toBe(i < MAX_PROPOSALS ? 'sent' : 'full')
    }
  })

  it('groupes ouverts : dates, prénom et places, jamais une participante ni un lien visio', async () => {
    const cohort = await createOpenCohort({ capacity: 3 })
    const { userId } = await buy({ cohort })
    await open((await propose({ cohort })).id)
    const { cohorts } = await listProposable(db)
    const row = cohorts.find(({ id }) => id === cohort.id)!
    expect(row).toEqual({ id: cohort.id, offerId: cohort.offerId, startsAt: cohort.startsAt, endsAt: cohort.endsAt, doula: 'Test', places: 1 })
    expect(JSON.stringify(cohorts)).not.toMatch(new RegExp(`visio|Groupe du test|${userId}|Nina`))
    await db.cohort.update({ where: { id: cohort.id }, data: { status: 'CLOSED' } })
    expect((await listProposable(db)).cohorts.map(({ id }) => id)).not.toContain(cohort.id)
  })

  it('expirée : plus de paiement, un nouveau lien au prix du jour, à la même adresse', async () => {
    const { id, offerId } = await propose({ price: 49000 })
    await db.offer.update({ where: { id: offerId }, data: { priceCents: 55000 } })
    expect((await readProposal(db, id)).priceCents, 'prix gardé jusqu\'à l\'expiration').toBe(49000)
    expect(await renewProposal(db, id, 'MOTHER')).toBe('unknown')
    const after = later(7 * DAY + MINUTE)
    expect((await readProposal(db, id, after)).state).toBe('expired')
    expect((await startProposal(db, provider, id, VERSIONS, SITE, after)).status).toBe('expired')
    expect(await renewProposal(db, id, 'MOTHER', after)).toBe('sent')
    expect(await readProposal(db, id, after)).toMatchObject({ state: 'open', priceCents: 55000 })
    expect(await db.saleNotice.count({ where: { proposalId: id, kind: 'PROPOSAL' } })).toBe(2)
  })
})

describe('paiement', () => {
  it('réussi : un compte, un accès, un e-mail, un reçu ; la doula de l\'appel accompagne', async () => {
    const { id, doula, call, order, userId, page } = await buy({ installments: 3 })
    expect(order).toMatchObject({ status: 'PARTIALLY_PAID', totalCents: 49000, callDoulaId: doula.id, doulaId: doula.id, termsVersion: 'vente-2', charterVersion: 'charte-1' })
    expect(order.payments.map(({ status, amountCents }) => [status, amountCents])).toEqual([['PAID', 16334], ['PENDING', 16333], ['PENDING', 16333]])
    expect(order.enrollment).toMatchObject({ userId, doulaId: doula.id, includedAppointments: 5, status: 'ACTIVE' })
    expect(await db.user.findUniqueOrThrow({ where: { id: userId } })).toMatchObject({ email: call.email, role: 'MOTHER', firstName: 'Nina', country: 'FR' })
    expect(await db.consent.count({ where: { userId } }), 'l\'accord sur la santé reste à part').toBe(0)

    // La même nouvelle, trois fois, en même temps, puis dans le désordre
    await Promise.all([notify(page), notify(page), notify(page)])
    const event = randomUUID()
    await notify(page, event)
    expect(await notify(page, event)).toBe('already')
    expect(await applyPayment(db, { ...(await provider.readPayment(page))!, status: 'open' })).toBe('waiting')
    expect(await applyPayment(db, { ...(await provider.readPayment(page))!, status: 'expired' })).toBe('already')
    expect(await db.enrollment.count({ where: { userId } })).toBe(1)
    expect(await countNotices(order.id, 'WELCOME')).toBe(1)
    expect(await db.order.count({ where: { proposalId: id } })).toBe(1)
    expect((await startProposal(db, provider, id, VERSIONS, SITE)).status).toBe('paid')
  })

  it('l\'accès ne s\'ouvre pas sans le prestataire : ouvrir la page ou revenir ne suffit pas', async () => {
    const { id } = await propose()
    const page = await open(id)
    expect(await notify(page)).toBe('waiting')
    expect(await notify(`test_page_${randomToken()}`)).toBe('unknown')
    expect((await getOrder(id)).status).toBe('PENDING')
    expect(await db.enrollment.count({ where: { order: { proposalId: id } } })).toBe(0)
  })

  it('deux onglets, vingt clics : une seule commande et une seule page de paiement', async () => {
    const { id } = await propose({ installments: 3 })
    await Promise.all(Array.from({ length: 10 }, () => startProposal(db, provider, id, VERSIONS, SITE)))
    await Promise.all(Array.from({ length: 10 }, () => startProposal(db, provider, id, VERSIONS, SITE)))
    expect(await db.order.count({ where: { proposalId: id } })).toBe(1)
    expect(await db.paymentAttempt.count({ where: { payment: { order: { proposalId: id } } } })).toBe(1)
  })

  it('montant ou devise différents de la base : aucun accès, l\'administrateur est prévenu', async () => {
    const admin = await createUser('ADMIN')
    for (const wrong of [{ amountCents: 100 }, { currency: 'XOF' }]) {
      const { id } = await propose()
      const page = await open(id)
      await payPage(redis, page)
      expect(await applyPayment(db, { ...(await provider.readPayment(page))!, ...wrong })).toBe('attention')
      const order = await getOrder(id)
      expect(order).toMatchObject({ attention: 'MISMATCH', enrollment: null, userId: null })
      expect((await readProposal(db, id)).state).toBe('problem')
      expect((await startProposal(db, provider, id, VERSIONS, SITE)).status, 'pas de second paiement').toBe('unavailable')
    }
    expect(await db.accountNotice.count({ where: { userId: admin.id, kind: 'SALE_ATTENTION' } })).toBeGreaterThan(0)
  })

  it('refusé puis réussi : rien n\'est perdu', async () => {
    const { id } = await propose()
    const page = await open(id), state = (await provider.readPayment(page))!
    expect(await applyPayment(db, { ...state, status: 'failed' })).toBe('done')
    expect((await readProposal(db, id)).state).toBe('open')
    const second = await open(id)
    expect(second).not.toBe(page)
    await payPage(redis, second)
    await notify(second)
    expect((await getOrder(id)).payments[0]!.status).toBe('PAID')
  })

  it('notification perdue : la vérification régulière ouvre l\'accès', async () => {
    const before = later(-5 * MINUTE), { id } = await propose({ now: before })
    const page = await open(id, before)
    await payPage(redis, page)
    await runSales(db, provider)
    expect((await getOrder(id)).enrollment).toMatchObject({ status: 'ACTIVE' })
  })

  it('compte existant : l\'achat s\'y ajoute, et la proposition ne le dit pas', async () => {
    const mother = await createUser()
    const { id } = await propose({ email: mother.email })
    expect(JSON.stringify(await readProposal(db, id))).not.toContain(mother.id)
    const page = await open(id)
    await payPage(redis, page)
    await notify(page)
    expect((await getOrder(id)).userId).toBe(mother.id)
    expect(await db.user.findUniqueOrThrow({ where: { id: mother.id } })).toMatchObject({ firstName: 'Test' })
    const other = await buy()
    expect((await readPurchases(db, mother.id)).purchases).toHaveLength(1)
    expect(JSON.stringify(await readPurchases(db, mother.id))).not.toContain(other.order.id)
  })

  it('annulée pendant le paiement : rien ne s\'ouvre, la mère et l\'administrateur sont prévenus, puis tout est rendu', async () => {
    const admin = await createUser('ADMIN'), { id } = await propose()
    const page = await open(id)
    expect(await cancelProposal(db, admin.id, id)).toBe(true)
    await payPage(redis, page)
    expect(await notify(page)).toBe('attention')
    const order = await getOrder(id)
    expect(order).toMatchObject({ attention: 'OFFER_CANCELLED', enrollment: null })
    expect(await countNotices(order.id, 'PROBLEM')).toBe(1)
    expect((await readSale(db, id))!.refundableCents).toBe(49000)
    const refund = await requestRefund(db, admin.id, order.id, { amountCents: 49000, expected: 49000, reason: 'PAYMENT_ERROR' })
    expect(refund).toMatchObject({ status: 'done', isFull: true })
    expect((await getOrder(id)).attention, 'réglée seulement une fois l\'argent rendu').toBe('OFFER_CANCELLED')
    if (refund.status === 'done') await sendRefund(db, provider, refund.ids[0]!)
    expect((await getOrder(id)).attention).toBeNull()
  })
})

describe('places d\'un groupe', () => {
  it('dernière place demandée par deux mères en même temps : une seule paie', async () => {
    const cohort = await createOpenCohort({ capacity: 1 })
    const [a, b] = [await propose({ cohort }), await propose({ cohort })]
    const results = await Promise.all([a, b].map(({ id }) => startProposal(db, provider, id, VERSIONS, SITE)))
    expect(results.map(({ status }) => status).sort()).toEqual(['cohort-full', 'open'])
    expect(await countTaken(db, cohort.id, new Date())).toBe(1)
  })

  it('page abandonnée : la place se libère après 32 minutes, pas avant', async () => {
    const cohort = await createOpenCohort({ capacity: 1 }), before = later(-33 * MINUTE)
    const [a, b] = [await propose({ cohort, now: before }), await propose({ cohort, now: before })]
    await open(a.id, before)
    expect((await startProposal(db, provider, b.id, VERSIONS, SITE, new Date(before.getTime() + 31 * MINUTE))).status).toBe('cohort-full')
    await runSales(db, provider)
    expect((await getOrder(a.id)).payments[0]!.attempts[0]!.status).toBe('EXPIRED')
    expect((await startProposal(db, provider, b.id, VERSIONS, SITE)).status).toBe('open')
    expect((await startProposal(db, provider, a.id, VERSIONS, SITE)).status).toBe('cohort-full')
  })

  it('payée trop tard, groupe complet : aucun accès, aucun prélèvement ensuite, remboursement à préparer', async () => {
    const cohort = await createOpenCohort({ capacity: 1 }), before = later(-33 * MINUTE)
    const slow = await propose({ cohort, now: before, installments: 3 })
    const page = await open(slow.id, before)
    // Payée chez le prestataire à la dernière minute, mais annoncée après la vente de la place
    await redis.set(`testpay:payment:${page}`, JSON.stringify({ ...JSON.parse((await redis.get(`testpay:payment:${page}`))!), status: 'paid', paymentRef: `test_money_${randomToken()}`, methodRef: 'test_card_x' }))
    await buy({ cohort })
    expect(await notify(page)).toBe('attention')
    const order = await getOrder(slow.id)
    expect(order).toMatchObject({ attention: 'COHORT_FULL', status: 'CANCELLED', enrollment: null, providerMethodId: null })
    expect(order.payments.map(({ status }) => status)).toEqual(['PAID', 'CANCELLED', 'CANCELLED'])
    expect(await countNotices(order.id, 'PROBLEM')).toBe(1)
    expect(await db.enrollment.count({ where: { cohortId: cohort.id } })).toBe(1)
  })

  it('confié à une autre doula pendant le paiement : c\'est elle qui accompagne', async () => {
    const cohort = await createOpenCohort(), next = await createCallDoula(), admin = await createUser('ADMIN')
    const sale = await propose({ cohort, installments: 3 })
    const page = await open(sale.id)
    await db.$transaction(tx => handOverCohort(tx, admin.id, cohort.id, next.id, new Date()))
    await payPage(redis, page)
    await notify(page)
    const order = await getOrder(sale.id)
    expect(order).toMatchObject({ doulaId: next.id, callDoulaId: sale.doula.id, enrollment: { doulaId: next.id } })
    for (const [userId, kind] of [[cohort.doulaId, 'WORK_TAKEN'], [next.id, 'WORK_GIVEN']] as const) expect(await db.accountNotice.count({ where: { userId, kind } }), kind).toBeGreaterThan(0)
  })
})

describe('attribution', () => {
  it('groupe d\'une autre doula : elle reçoit l\'accès, celle de l\'appel n\'en garde aucun', async () => {
    const cohort = await createOpenCohort(), sale = await propose({ cohort })
    expect(await readProposal(db, sale.id)).toMatchObject({ isOther: true, sessions: { length: 6 } })
    const page = await open(sale.id)
    await payPage(redis, page)
    await notify(page)
    expect(await db.enrollment.count({ where: { order: { proposalId: sale.id }, doulaId: cohort.doulaId } })).toBe(1)
    expect(await db.enrollment.count({ where: { doulaId: sale.doula.id } })).toBe(0)
    expect(await listCallProposals(db, sale.doula.id, [sale.call.id])).toEqual({ [sale.call.id]: 'accepted' })
  })

  it('doula arrêtée après l\'envoi : la proposition ne se paie plus', async () => {
    const admin = await createUser('ADMIN'), { id, doula } = await propose()
    await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'DISABLED' } })
    expect((await readProposal(db, id)).state).toBe('unavailable')
    expect((await startProposal(db, provider, id, VERSIONS, SITE)).status).toBe('unavailable')
    expect(await renewProposal(db, id, { adminId: admin.id }, later(8 * DAY))).toBe('doula')
  })

  it('doula arrêtée pendant le paiement : aucun accès chez elle, l\'argent est à rendre', async () => {
    const { id, doula } = await propose(), page = await open(id)
    await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'DISABLED' } })
    await payPage(redis, page)
    expect(await notify(page)).toBe('attention')
    const order = await getOrder(id)
    expect(order).toMatchObject({ attention: 'OFFER_CANCELLED', enrollment: null, userId: null })
    expect(await db.enrollment.count({ where: { doulaId: doula.id } })).toBe(0)
    expect(await countNotices(order.id, 'PROBLEM')).toBe(1)
  })

  it('l\'administrateur change la doula d\'une mère : elle et les deux doulas sont prévenues', async () => {
    const { order, userId, doula, id } = await buy(), next = await createCallDoula(), admin = await createUser('ADMIN')
    expect(await reassignClient(db, redis, admin.id, order.enrollment!.id, next.id, [])).toBe('done')
    expect(await db.enrollment.findUniqueOrThrow({ where: { orderId: order.id } })).toMatchObject({ doulaId: next.id })
    for (const [who, kind] of [[userId, 'DOULA_CHANGED'], [doula.id, 'WORK_TAKEN'], [next.id, 'WORK_GIVEN']] as const) expect(await db.accountNotice.count({ where: { userId: who, kind } }), kind).toBeGreaterThan(0)
    const sale = (await readSale(db, id))!
    expect(sale.events[0]).toMatchObject({ action: 'doula_changed', actor: 'ADMIN', by: 'Test' })
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).callDoulaId, 'gardée pour la rémunération').toBe(doula.id)
  })
})

describe('trois échéances', () => {
  /** Fait passer le temps jour par jour, comme le worker. */
  async function live(from: number, to: number, provide = provider) {
    for (let day = from; day <= to; day++) await runSales(db, provide, later(day * DAY + MINUTE))
  }
  const states = async (id: string) => (await getOrder(id)).payments.map(({ status }) => status)

  it('annoncées trois jours avant, prélevées à 30 et 60 jours, une seule fois', async () => {
    const { id, order, userId } = await buy({ installments: 3 })
    await live(0, 26)
    expect(await countNotices(order.id, 'INSTALLMENT_SOON')).toBe(0)
    await live(27, 29)
    expect(await countNotices(order.id, 'INSTALLMENT_SOON')).toBe(1)
    expect(await states(id)).toEqual(['PAID', 'PENDING', 'PENDING'])
    await Promise.all([live(30, 30), live(30, 30), live(30, 30)])
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PENDING'])
    await live(31, 61)
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PAID'])
    const done = await getOrder(id)
    expect(done.status).toBe('PAID')
    expect(done.payments.flatMap(({ attempts }) => attempts)).toHaveLength(3)
    expect(new Set(done.payments.map(({ providerPaymentId }) => providerPaymentId)).size).toBe(3)
    expect(await countNotices(order.id, 'RECEIPT')).toBe(2)
    expect((await readPurchases(db, userId)).purchases[0]!.payments.map(({ status }) => status)).toEqual(['PAID', 'PAID', 'PAID'])
  }, 60_000)

  it('échec : deux rappels, suspension après 7 jours, pas de second débit, puis reprise dès le paiement', async () => {
    const { id, order, userId } = await buy({ installments: 3, next: 'refused' })
    await live(27, 30)
    expect(await states(id)).toEqual(['PAID', 'FAILED', 'PENDING'])
    expect(await countNotices(order.id, 'INSTALLMENT_FAILED')).toBe(1)
    await live(31, 36)
    expect([await countNotices(order.id, 'REMINDER_ONE'), await countNotices(order.id, 'REMINDER_TWO')]).toEqual([1, 1])
    expect(await access(order.id)).toBe('ACTIVE')
    await live(37, 38)
    expect(await access(order.id)).toBe('SUSPENDED')
    expect(await countNotices(order.id, 'SUSPENDED')).toBe(1)
    await live(57, 61)
    expect(await states(id), 'une échéance impayée bloque la suivante').toEqual(['PAID', 'FAILED', 'PENDING'])
    expect(await db.user.count({ where: { id: userId } }), 'le compte reste').toBe(1)

    const late = order.payments[1]!
    const stranger = await createUser()
    expect((await startInstallment(db, provider, stranger.id, late.id, SITE)).status).toBe('unknown')
    const result = await startInstallment(db, provider, userId, late.id, SITE)
    const page = result.status === 'open' ? result.url.split('#')[1]! : ''
    await payPage(redis, page)
    await notify(page)
    expect(await access(order.id)).toBe('ACTIVE')
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PENDING'])
    expect((await startInstallment(db, provider, userId, late.id, SITE)).status).toBe('paid')
    // La nouvelle carte sert à la suite, après une vraie annonce
    await live(62, 65)
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PAID'])
  }, 60_000)

  it('annonce en retard : jamais de débit avant deux jours', async () => {
    const { id } = await buy({ installments: 3 })
    await live(40, 41)
    expect((await states(id))[1]).toBe('PENDING')
    await live(42, 42)
    expect((await states(id))[1]).toBe('PAID')
  })

  it('coupure au milieu d\'un prélèvement : la reprise ne débite pas deux fois', async () => {
    const { id } = await buy({ installments: 3 })
    await live(27, 29)
    let charges = 0
    const broken: PaymentProvider = { ...provider, async chargeInstallment(charge) {
      charges++
      await provider.chargeInstallment(charge)
      throw new Error('réseau')
    } }
    await live(30, 30, broken)
    expect(charges).toBe(1)
    expect((await states(id))[1]).toBe('PENDING')
    await runSales(db, provider, later(30 * DAY + 10 * MINUTE))
    const { payments } = await getOrder(id)
    expect(payments[1]!.status).toBe('PAID')
    expect(payments[1]!.attempts).toHaveLength(1)
  })

  it('compte supprimé avec des échéances : plus aucun débit, seule la trace comptable reste, l\'administrateur est prévenu', async () => {
    const admin = await createUser('ADMIN'), cohort = await createOpenCohort()
    const { id, order, userId, call } = await buy({ cohort, installments: 3 })
    await deleteAccount(db, redis, userId)
    const kept = await getOrder(id)
    expect(kept).toMatchObject({ userId: null, cohortId: null, providerMethodId: null, attention: 'ACCOUNT_DELETED', totalCents: 14900, enrollment: null })
    expect(kept.payments.map(({ status }) => status)).toEqual(['PAID', 'CANCELLED', 'CANCELLED'])
    expect(await db.accountNotice.count({ where: { userId: admin.id, kind: 'SALE_ATTENTION' } })).toBe(1)
    await live(27, 61)
    expect(await states(id)).toEqual(['PAID', 'CANCELLED', 'CANCELLED'])
    expect(await db.discoveryCall.count({ where: { id: call.id } })).toBe(0)
    expect(await db.saleNotice.count({ where: { orderId: order.id, sentAt: null, cancelledAt: null } })).toBe(0)
    expect(JSON.stringify(await readSale(db, id))).not.toMatch(new RegExp(`Nina|${call.email}`))
  }, 60_000)
})

describe('remboursement', () => {
  it('partiel, total, double et trop grand : jamais plus que le montant payé', async () => {
    const admin = await createUser('ADMIN'), { order, id } = await buy(), { id: enrollmentId, doulaId } = order.enrollment!
    const visit = await db.appointment.create({ data: { enrollmentId, doulaId, startsAt: later(5 * DAY), endsAt: later(5 * DAY + 90 * MINUTE) } })
    const ask = (amountCents: number, expected: number) => requestRefund(db, admin.id, order.id, { amountCents, expected, reason: 'REQUESTED' })
    expect((await ask(49001, 49000)).status).toBe('too-high')
    expect((await ask(-1, 49000)).status).toBe('too-high')
    const both = await Promise.all([ask(30000, 49000), ask(30000, 49000)])
    expect(both.map(({ status }) => status).sort()).toEqual(['changed', 'done'])
    expect(await access(order.id), 'un remboursement partiel garde l\'accès').toBe('ACTIVE')
    expect(await db.appointment.findUnique({ where: { id: visit.id } })).toMatchObject({ status: 'SCHEDULED' })
    const last = await ask(19000, 19000)
    expect(last).toMatchObject({ status: 'done', isFull: true })
    expect(await access(order.id), 'rien ne se ferme avant la confirmation du prestataire').toBe('ACTIVE')
    expect((await ask(1, 0)).status).toBe('too-high')
    for (const result of [...both, last]) {
      if (result.status !== 'done') continue
      for (const refund of result.ids) await Promise.all([sendRefund(db, provider, refund), sendRefund(db, provider, refund)])
    }
    expect(await access(order.id)).toBe('ENDED')
    expect(await countNotices(order.id, 'REFUNDED')).toBe(2)
    // Tout est rendu : son rendez-vous à venir est annulé, elle et sa doula sont prévenues
    expect(await db.appointment.findUnique({ where: { id: visit.id } })).toMatchObject({ status: 'CANCELLED' })
    expect(await db.agendaNotice.count({ where: { appointmentId: visit.id, kind: 'CANCELLED', cancelledAt: null } })).toBe(2)
    expect((await listSales(db, { state: 'refunded', page: 0 })).sales.find(sale => sale.id === id)).toMatchObject({ refundedCents: 49000 })
  })

  it('la base refuse aussi, même si le code se trompe', async () => {
    const { order } = await buy(), data = { paymentId: order.payments[0]!.id, currency: 'EUR', requestId: randomUUID() }
    await expect(db.refund.create({ data: { ...data, amountCents: 49001 } })).rejects.toThrow('refund_too_high')
    await expect(db.refund.create({ data: { ...data, amountCents: 1, currency: 'XOF' } })).rejects.toThrow('refund_too_high')
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => db.refund.create({ data: { ...data, amountCents: 30000 } })))
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    await expect(db.payment.update({ where: { id: data.paymentId }, data: { amountCents: 1 } })).rejects.toThrow('order_total_mismatch')
  })

  it('sur trois échéances : tout est rendu, et les suivantes s\'arrêtent', async () => {
    const admin = await createUser('ADMIN'), { order, id } = await buy({ installments: 3 })
    await requestRefund(db, admin.id, order.id, { amountCents: 16334, expected: 16334, reason: 'GOODWILL' })
    expect((await getOrder(id)).payments.map(({ status }) => status)).toEqual(['PAID', 'CANCELLED', 'CANCELLED'])
  })

  it('refusé par le prestataire : à traiter, et le montant redevient disponible', async () => {
    const admin = await createUser('ADMIN'), { order, id } = await buy()
    const result = await requestRefund(db, admin.id, order.id, { amountCents: 100, expected: 49000, reason: 'OTHER' })
    if (result.status !== 'done') throw new Error(result.status)
    await sendRefund(db, { ...provider, refund: async () => ({ id: `r_${randomUUID()}`, status: 'failed' }) }, result.ids[0]!)
    expect(await readSale(db, id)).toMatchObject({ attention: 'REFUND_FAILED', refundableCents: 49000 })
  })
})

describe('traces', () => {
  it('le journal des ventes ne se modifie pas et ne s\'efface pas', async () => {
    const { id } = await propose()
    const event = await db.saleEvent.findFirstOrThrow({ where: { proposalId: id } })
    await expect(db.saleEvent.update({ where: { id: event.id }, data: { amountCents: 1 } })).rejects.toThrow()
    await expect(db.saleEvent.delete({ where: { id: event.id } })).rejects.toThrow()
    await expect(db.saleEvent.deleteMany()).rejects.toThrow()
    expect(await db.saleEvent.findUnique({ where: { id: event.id } })).toEqual(event)
    await expect(db.$executeRaw`TRUNCATE sale_events`).rejects.toThrow('sale_events_append_only')
  })

  it('relevé : les montants, aucun nom de mère ; export de la mère : ses achats, aucun secret', async () => {
    const { order, userId, call, doula } = await buy()
    await db.user.update({ where: { id: doula.id }, data: { firstName: '=1+1' } })
    const csv = await exportSales(db, { from: later(-DAY), to: later(DAY) })
    const line = csv.split('\r\n').find(row => row.includes(order.payments[0]!.providerPaymentId!))!
    expect(line).toContain('"490,00"')
    expect(line).toContain('"\'=1+1"')
    expect(csv).not.toMatch(new RegExp(`Nina|${call.email}`))
    const mine = JSON.stringify(await buildExport(db, userId, []))
    expect(mine).toContain('charte-1')
    expect(mine).not.toMatch(/test_money_|test_card_|=1\+1/)
  })

  it('l\'accueil compte les retards, les cas à traiter et les propositions qui expirent', async () => {
    const { id: admin } = await createUser('ADMIN'), before = await readOverview(db, admin)
    await propose({ now: later(-6 * DAY) })
    const { order } = await buy()
    await db.order.update({ where: { id: order.id }, data: { attention: 'PAID_TWICE' } })
    const { sales } = await readOverview(db, admin)
    expect(sales.expiring).toBeGreaterThan(before.sales.expiring)
    expect(sales.todo).toBeGreaterThan(before.sales.todo)
  })

  it('un essai inconnu ou déjà fini ne change rien', async () => {
    await refreshAttempt(db, provider, randomUUID())
    expect(await applyPayment(db, { providerId: 'x', reference: '\' OR 1=1', status: 'paid', amountCents: 1, currency: 'EUR', paymentRef: 'x', methodRef: null })).toBe('unknown')
  })
})

it('check:publication lit les mêmes prix et la même adresse que le site', async () => {
  const undo = new Error('annulé')
  await expect(db.$transaction(async (tx) => {
    const labels = async () => (await listTasks(tx as typeof db, [])).filter(({ name }) => ['Prix', 'Contact'].includes(name)).map(({ detail }) => detail)
    await tx.offer.updateMany({ data: { isActive: false } })
    await tx.setting.updateMany({ data: { contactEmail: null } })
    expect(await labels()).toEqual(['Prix manquant\u00A0: accompagnement en groupe', 'Prix manquant\u00A0: accompagnement individuel', 'Adresse e-mail de contact manquante ou fictive'])
    for (const type of ['GROUP', 'INDIVIDUAL'] as const) await tx.offer.create({ data: { slug: randomUUID(), type, priceCents: 14900, isActive: true } })
    await tx.setting.upsert({ where: { id: 1 }, create: { id: 1, contactEmail: 'bonjour@example.com' }, update: { contactEmail: 'bonjour@example.com' } })
    expect(await labels()).toEqual(['Adresse e-mail de contact manquante ou fictive'])
    // Rien ne reste : les autres tests partagent ces tables
    throw undo
  })).rejects.toBe(undo)
})

it('programme : ouvert par l\'achat, fermé aussitôt par un remboursement complet', async () => {
  await ensureModules()
  const admin = await createUser('ADMIN'), { order, userId } = await buy()
  const look = () => openModule(db, { userId, role: 'MOTHER' }, 'nourrir-bebe', { showDrafts: true })
  expect(await look()).toMatchObject({ status: 'open' })
  // Une partie seulement : elle garde son programme
  expect(await requestRefund(db, admin.id, order.id, { amountCents: 1000, expected: 49000, reason: 'GOODWILL' })).toMatchObject({ status: 'done', isFull: false })
  expect(await look()).toMatchObject({ status: 'open' })
  const all = await requestRefund(db, admin.id, order.id, { amountCents: 48000, expected: 48000, reason: 'REQUESTED' })
  expect(all).toMatchObject({ status: 'done', isFull: true })
  // Les deux remboursements confirmés par le prestataire : c'est ce qui ferme
  for (const { id } of await db.refund.findMany({ where: { payment: { orderId: order.id } } })) await sendRefund(db, provider, id)
  expect(await look()).toMatchObject({ status: 'locked', reason: 'ended' })
})
