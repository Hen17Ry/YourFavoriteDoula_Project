import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { startCardChange } from '../../server/utils/cards'
import { startInstallment, startProposal } from '../../server/utils/checkout'
import { closeAfterDispute } from '../../server/utils/disputes'
import { deliverAccountNotice } from '../../server/utils/account-notices'
import { runSales } from '../../server/utils/installments'
import type { SealedMail } from '../../server/utils/mail'
import { pauseJourney } from '../../server/utils/pause'
import { catchUpEvents, handleEvent, noteNotification } from '../../server/utils/payment-events'
import { requestRefund, sendRefund } from '../../server/utils/refunds'
import { readProposal, sendProposal } from '../../server/utils/proposals'
import { readPurchases, readSale } from '../../server/utils/sales'
import { createFakeStripe, signEvent } from '../fake-stripe'
import { createCallDoula, createDoneCall, createSoloOffer, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const SITE = 'http://localhost:3000', MINUTE = 60_000, DAY = 86_400_000
const ACCEPTED = { terms: 'vente-2', charter: 'charte-1', card: true }
const later = (ms: number) => new Date(Date.now() + ms)
type Fake = ReturnType<typeof createFakeStripe>

/** Passe seul (vitest.config.ts) : il fait avancer toutes les échéances de la base. */
async function propose(fake: Fake, installments: 1 | 3 = 1) {
  const doula = await createCallDoula(), call = await createDoneCall(doula.id), offer = await createSoloOffer()
  await sendProposal(db, doula.id, { callId: call.id, offerId: offer.id, cohortId: null, installments })
  const { id } = await db.proposal.findFirstOrThrow({ where: { callId: call.id } })
  const start = (accepted = ACCEPTED, now = new Date()) => startProposal(db, fake.provider, id, accepted, SITE, now)
  return { id, call, start, offer }
}
const sessionOf = (result: { status: string, url?: string }) => result.url!.split('/').at(-1)!
/** Un événement signé, vérifié, noté puis traité, comme par la route et le worker. */
async function receive(fake: Fake, type: string, object: object, now = new Date()) {
  const { body, signature } = signEvent(type, object)
  const notification = fake.provider.verifyNotification(body, signature)!
  await noteNotification(db, notification, now)
  return handleEvent(db, fake.provider, notification.id, now)
}
const completed = (fake: Fake, id: string) => receive(fake, 'checkout.session.completed', { id, mode: fake.table('sessions').get(id)!.mode })
const getOrder = (proposalId: string) => db.order.findFirstOrThrow({ where: { proposalId }, include: { enrollment: true, payments: { orderBy: { installmentNumber: 'asc' } } } })
async function buy(installments: 1 | 3 = 1) {
  const fake = createFakeStripe(), sale = await propose(fake, installments), page = sessionOf(await sale.start()), paid = fake.complete(page)
  expect(await completed(fake, page)).toBe('done')
  const order = await getOrder(sale.id)
  return { fake, ...sale, page, ...paid, intent: paid.intent!, order, userId: order.userId! }
}
const states = async (id: string) => (await getOrder(id)).payments.map(({ status }) => status)
const intents = (fake: Fake) => [...fake.table('payment_intents').values()].filter(({ status }) => status === 'succeeded')

describe('paiement en une fois', () => {
  it('seul un événement vérifié ouvre l\'accès, une seule fois', async () => {
    const fake = createFakeStripe(), { id, start } = await propose(fake), page = sessionOf(await start())
    fake.complete(page)
    expect((await getOrder(id)).enrollment, 'payé chez Stripe, pas encore annoncé').toBeNull()
    const { body, signature } = signEvent('checkout.session.completed', { id: page, mode: 'payment' })
    const notification = fake.provider.verifyNotification(body, signature)!
    expect((await Promise.all([1, 2, 3].map(() => noteNotification(db, notification)))).filter(Boolean), 'reçu trois fois, noté une fois').toHaveLength(1)
    await Promise.all([1, 2, 3].map(() => handleEvent(db, fake.provider, notification.id)))
    expect(await handleEvent(db, fake.provider, notification.id)).toBe('already')
    const order = await getOrder(id)
    expect(order).toMatchObject({ status: 'PAID', providerMethodId: null, cardAcceptedAt: null, enrollment: { status: 'ACTIVE' } })
    expect(await db.saleNotice.count({ where: { orderId: order.id, kind: 'WELCOME' } })).toBe(1)
    expect(await db.providerEvent.findUnique({ where: { id: notification.id } }), 'aucun contenu gardé').toEqual({ id: notification.id, type: notification.type, subject: `payment:${page}`, receivedAt: expect.any(Date), doneAt: expect.any(Date) })
  })

  it('lue pendant que le paiement s\'enregistre : jamais « à payer » alors qu\'elle vient de payer', async () => {
    for (let round = 0; round < 5; round++) {
      const fake = createFakeStripe(), { id, start } = await propose(fake), page = sessionOf(await start())
      fake.complete(page)
      const seen: string[] = []
      let isOver = false
      const look = async () => {
        while (!isOver) {
          const { state, paying } = await readProposal(db, id)
          seen.push(`${state}${paying ? ', en attente' : ''}`)
        }
      }
      await Promise.all([look(), look(), look(), look(), completed(fake, page).finally(() => isOver = true)])
      expect(new Set(seen)).not.toContain('open')
    }
  }, 60_000)

  it('mauvais montant, mauvaise devise ou autre mode : aucun accès', async () => {
    for (const [change, attention] of [[{ amount_total: 100 }, 'MISMATCH'], [{ currency: 'xof' }, 'MISMATCH'], [{ livemode: true }, null]] as const) {
      const fake = createFakeStripe(), { id, start } = await propose(fake), page = sessionOf(await start())
      fake.complete(page)
      Object.assign(fake.table('sessions').get(page)!, change)
      await completed(fake, page)
      expect(await getOrder(id), JSON.stringify(change)).toMatchObject({ enrollment: null, attention })
    }
  })

  it('un autre paiement qui cite la même référence ne paie rien', async () => {
    const fake = createFakeStripe(), { id, start } = await propose(fake), page = sessionOf(await start())
    const { providerId } = await fake.provider.createPayment({ reference: String(fake.table('sessions').get(page)!.client_reference_id), amountCents: 49000, currency: 'EUR', label: 'x', email: null, saveMethod: true, methodRef: null, returnUrl: SITE, cancelUrl: SITE, expiresAt: later(40 * MINUTE) }).catch(() => ({ providerId: '' }))
    if (providerId) fake.complete(providerId)
    if (providerId) await completed(fake, providerId)
    expect((await getOrder(id)).enrollment).toBeNull()
  })

  it('Stripe en panne à l\'ouverture : rien n\'est bloqué, une minute plus tard une nouvelle page s\'ouvre', async () => {
    const fake = createFakeStripe(), { id, start } = await propose(fake)
    fake.state.isDown = true
    await expect(start()).rejects.toThrow()
    fake.state.isDown = false
    expect((await start(ACCEPTED, later(2 * MINUTE))).status).toBe('open')
    expect((await getOrder(id)).status).toBe('PENDING')
  }, 30_000)

  it('événement perdu : la comparaison régulière le retrouve, une seule fois', async () => {
    const fake = createFakeStripe(), { id, start } = await propose(fake), page = sessionOf(await start())
    fake.complete(page)
    fake.add('events', 'evt', { type: 'checkout.session.completed', data: { object: { id: page, mode: 'payment' } } })
    expect(await catchUpEvents(db, fake.provider)).toBe(1)
    expect(await catchUpEvents(db, fake.provider)).toBe(0)
    await runSales(db, fake.provider)
    expect((await getOrder(id)).enrollment?.status).toBe('ACTIVE')
  })
})

describe('paiement en trois fois', () => {
  it('sans accord pour garder la carte : refusé ; avec : la date est gardée', async () => {
    const fake = createFakeStripe(), { id, start } = await propose(fake, 3)
    expect((await start({ ...ACCEPTED, card: false })).status).toBe('card-consent')
    expect(await db.order.count({ where: { proposalId: id } })).toBe(0)
    await start()
    expect((await getOrder(id)).cardAcceptedAt).not.toBeNull()
  })

  it('trois débits, au centime, puis la carte est effacée chez Stripe', async () => {
    const { fake, id } = await buy(3)
    for (const day of [27, 30, 30, 57, 60]) await Promise.all([runSales(db, fake.provider, later(day * DAY + MINUTE)), runSales(db, fake.provider, later(day * DAY + MINUTE))])
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PAID'])
    expect(intents(fake).map(({ amount }) => amount)).toEqual([16334, 16333, 16333])
    await runSales(db, fake.provider, later(60 * DAY + 2 * MINUTE))
    expect((await getOrder(id)).providerMethodId).toBeNull()
    expect(fake.table('customers').size).toBe(0)
  }, 60_000)

  it('la banque veut une confirmation : un e-mail, puis elle paie elle-même, une seule fois', async () => {
    const { fake, id, order, userId } = await buy(3)
    await runSales(db, fake.provider, later(27 * DAY))
    fake.state.bank = 'authentication_required'
    for (let i = 0; i < 3; i++) await runSales(db, fake.provider, later(30 * DAY + MINUTE))
    expect(await states(id)).toEqual(['PAID', 'FAILED', 'PENDING'])
    expect(await db.saleNotice.count({ where: { orderId: order.id, kind: 'INSTALLMENT_CONFIRM' } })).toBe(1)
    expect(await db.saleNotice.count({ where: { orderId: order.id, kind: 'INSTALLMENT_FAILED' } })).toBe(0)
    expect((await readPurchases(db, userId)).purchases[0]!.payments[1]!.failure).toBe('AUTHENTICATION')
    const page = sessionOf(await startInstallment(db, fake.provider, userId, order.payments[1]!.id, SITE))
    expect((fake.table('sessions').get(page)!.asked as Record<string, string>).customer, 'la même cliente chez Stripe').toBe(order.providerMethodId!.split('/')[0])
    fake.complete(page)
    await completed(fake, page)
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PENDING'])
    expect(intents(fake)).toHaveLength(2)
  }, 60_000)

  it('carte changée : la nouvelle sert, l\'ancienne est effacée ; jamais celle d\'une autre', async () => {
    const { fake, id, order, userId, card } = await buy(3), stranger = await createUser()
    const change = (who: string) => startCardChange(db, fake.provider, who, order.id, SITE)
    expect((await change(stranger.id)).status).toBe('unknown')
    const [first, second] = [await change(userId), await change(userId)]
    expect(first).toEqual(second)
    const page = sessionOf(first), next = fake.complete(page)
    await completed(fake, page)
    await completed(fake, page)
    expect((await getOrder(id)).providerMethodId).toBe(`${next.customer}/${next.card}`)
    await runSales(db, fake.provider)
    expect(fake.table('payment_methods').get(card)!.customer).toBeNull()
    expect(fake.table('payment_methods').get(next.card)!.customer).toBe(next.customer)
    await pauseJourney(db, userId, true, new Date()).catch(() => {})
    if (await db.journey.count({ where: { userId, pausedAt: { not: null } } })) expect((await change(userId)).status).toBe('unavailable')
  }, 60_000)

  it('tout rendu ou compte supprimé : plus aucun débit, et la carte s\'efface', async () => {
    const admin = await createUser('ADMIN')
    for (const how of ['refund', 'delete'] as const) {
      const { fake, order, userId } = await buy(3)
      if (how === 'refund') expect((await requestRefund(db, admin.id, order.id, { amountCents: 16334, expected: 16334, reason: 'REQUESTED' })).status).toBe('done')
      else await deleteAccount(db, redis, userId)
      for (const day of [0, 27, 30, 60]) await runSales(db, fake.provider, later(day * DAY + MINUTE))
      expect(intents(fake), how).toHaveLength(1)
      expect(fake.table('customers').size, how).toBe(0)
    }
  }, 60_000)
})

describe('remboursement', () => {
  it('en attente : l\'accès reste ; confirmé par Stripe : il se ferme ; refusé ensuite : à traiter', async () => {
    const admin = await createUser('ADMIN'), { fake, id, order } = await buy()
    fake.state.refund = 'pending'
    const result = await requestRefund(db, admin.id, order.id, { amountCents: 49000, expected: 49000, reason: 'REQUESTED' })
    if (result.status !== 'done') throw new Error(result.status)
    for (let i = 0; i < 3; i++) await sendRefund(db, fake.provider, result.ids[0]!)
    expect(await readSale(db, id)).toMatchObject({ access: 'ACTIVE', refundableCents: 0 })
    const refund = [...fake.table('refunds').values()]
    expect(refund).toHaveLength(1)
    refund[0]!.status = 'succeeded'
    await receive(fake, 'refund.updated', { id: refund[0]!.id })
    expect(await readSale(db, id)).toMatchObject({ access: 'ENDED', refundedCents: 49000 })
    refund[0]!.status = 'failed'
    for (let i = 0; i < 2; i++) await receive(fake, 'refund.failed', { id: refund[0]!.id })
    expect(await readSale(db, id)).toMatchObject({ attention: 'REFUND_FAILED', refundableCents: 49000 })
  })

  it('fait directement chez Stripe : signalé, rien n\'est deviné', async () => {
    const { fake, id, intent } = await buy()
    const refund = fake.add('refunds', 're', { payment_intent: intent, amount: 100, status: 'succeeded', metadata: {} })
    await receive(fake, 'refund.created', { id: refund.id })
    expect(await readSale(db, id)).toMatchObject({ attention: 'REFUNDED_OUTSIDE', access: 'ACTIVE', refundedCents: 0 })
  })
})

describe('contestation', () => {
  it('l\'accès reste, l\'administrateur reçoit la date limite, rien d\'autre n\'est débité ni remboursé', async () => {
    const admin = await createUser('ADMIN'), { fake, id, intent, order, userId } = await buy(3), due = later(7 * DAY)
    const dispute = fake.dispute(intent, 'needs_response', due, 16334)
    for (let i = 0; i < 2; i++) await receive(fake, 'charge.dispute.created', { id: dispute.id })
    const sale = await readSale(db, id)
    expect(sale).toMatchObject({ attention: 'DISPUTED', access: 'ACTIVE', refundableCents: 0 })
    expect(sale!.disputes).toMatchObject([{ status: 'NEEDS_RESPONSE', amountCents: 16334, dueAt: new Date(Math.floor(due.getTime() / 1000) * 1000) }])
    const notice = await db.accountNotice.findFirstOrThrow({ where: { userId: admin.id, kind: 'SALE_DISPUTED' } }), mails: SealedMail[] = []
    await deliverAccountNotice(db, notice.id, async mail => void mails.push(mail), SITE)
    expect(mails[0]!.text).toMatch(/Répondez avant le .*heure de Paris/)
    expect(mails[0]!.text).not.toMatch(/Nina|@/)
    for (const day of [27, 30, 60]) await runSales(db, fake.provider, later(day * DAY + MINUTE))
    expect(intents(fake)).toHaveLength(1)
    expect(await db.user.count({ where: { id: userId } })).toBe(1)
    // Gagnée : les échéances reprennent, après une nouvelle annonce
    dispute.status = 'won'
    await receive(fake, 'charge.dispute.closed', { id: dispute.id }, later(61 * DAY))
    expect((await readSale(db, id))!.refundableCents).toBe(16334)
    for (const day of [61, 64, 65, 68, 69]) await runSales(db, fake.provider, later(day * DAY + MINUTE))
    expect(await states(id)).toEqual(['PAID', 'PAID', 'PENDING'])
    expect(await db.saleEvent.count({ where: { orderId: order.id, action: { in: ['dispute_opened', 'dispute_won'] } } })).toBe(2)
  }, 60_000)

  it('après un remboursement complet : signalée, sans rien rouvrir, rendre ni débiter, même gagnée', async () => {
    const admin = await createUser('ADMIN'), { fake, id, intent, order } = await buy(3)
    const result = await requestRefund(db, admin.id, order.id, { amountCents: 16334, expected: 16334, reason: 'REQUESTED' })
    if (result.status !== 'done') throw new Error(result.status)
    await sendRefund(db, fake.provider, result.ids[0]!)
    expect(await readSale(db, id)).toMatchObject({ access: 'ENDED', refundedCents: 16334 })
    const dispute = fake.dispute(intent, 'needs_response', later(7 * DAY), 16334)
    await receive(fake, 'charge.dispute.created', { id: dispute.id })
    expect(await readSale(db, id)).toMatchObject({ access: 'ENDED', attention: 'DISPUTED', refundableCents: 0, canClose: false })
    dispute.status = 'won'
    await receive(fake, 'charge.dispute.closed', { id: dispute.id }, later(20 * DAY))
    for (const day of [30, 33, 60, 63]) await runSales(db, fake.provider, later(day * DAY + MINUTE))
    expect(await readSale(db, id)).toMatchObject({ access: 'ENDED', refundableCents: 0 })
    expect(await states(id)).toEqual(['PAID', 'CANCELLED', 'CANCELLED'])
    expect([intents(fake).length, fake.table('refunds').size]).toEqual([1, 1])
  }, 60_000)

  it('perdue : l\'argent est déjà parti, aucun remboursement en plus', async () => {
    const admin = await createUser('ADMIN'), { fake, id, intent, order } = await buy()
    await receive(fake, 'charge.dispute.closed', { id: fake.dispute(intent, 'lost', later(DAY), 49000).id })
    expect(await readSale(db, id)).toMatchObject({ attention: 'DISPUTED', access: 'ACTIVE', refundableCents: 0 })
    expect((await requestRefund(db, admin.id, order.id, { amountCents: 1, expected: 0, reason: 'OTHER' })).status).toBe('too-high')
  })

  it('perdue : l\'accès reste ouvert, jusqu\'à ce que l\'administrateur le ferme, une seule fois et sans rien effacer', async () => {
    const admin = await createUser('ADMIN'), { fake, id, intent, order, userId } = await buy(3)
    const dispute = fake.dispute(intent, 'needs_response', later(7 * DAY), 16334)
    await receive(fake, 'charge.dispute.created', { id: dispute.id })
    // Pendant la contestation : personne ne ferme rien
    expect((await readSale(db, id))!.canClose).toBe(false)
    expect(await closeAfterDispute(db, admin.id, order.id)).toBe(false)
    dispute.status = 'lost'
    await receive(fake, 'charge.dispute.closed', { id: dispute.id })
    expect(await readSale(db, id)).toMatchObject({ access: 'ACTIVE', canClose: true, attention: 'DISPUTED' })
    expect(await db.accountNotice.count({ where: { userId: admin.id, kind: 'SALE_ATTENTION' } })).toBe(1)

    const both = await Promise.all([closeAfterDispute(db, admin.id, order.id), closeAfterDispute(db, admin.id, order.id)])
    expect(both.sort()).toEqual([false, true])
    expect(await readSale(db, id)).toMatchObject({ access: 'ENDED', canClose: false, attention: null })
    expect(await states(id)).toEqual(['PAID', 'CANCELLED', 'CANCELLED'])
    expect(await db.saleEvent.findMany({ where: { orderId: order.id, action: 'access_ended' } })).toMatchObject([{ actor: 'ADMIN', actorId: admin.id }])
    expect(await db.user.count({ where: { id: userId } })).toBe(1)
    expect(await closeAfterDispute(db, admin.id, randomUUID())).toBe(false)
  })

  it('arrivée avant le paiement qu\'elle concerne : elle attend, puis elle est prise en compte', async () => {
    const fake = createFakeStripe(), { id, start } = await propose(fake), page = sessionOf(await start()), { intent } = fake.complete(page)
    const { id: disputeId } = fake.dispute(intent!)
    expect(await receive(fake, 'charge.dispute.created', { id: disputeId })).toBe('later')
    await completed(fake, page)
    await runSales(db, fake.provider)
    expect(await readSale(db, id)).toMatchObject({ attention: 'DISPUTED', access: 'ACTIVE' })
  })

  it('inconnue : abandonnée après un jour, sans bloquer les suivantes', async () => {
    const fake = createFakeStripe(), { id } = fake.dispute(`pi_${randomUUID()}`)
    expect(await receive(fake, 'charge.dispute.created', { id })).toBe('later')
    const event = await db.providerEvent.findFirstOrThrow({ where: { subject: `dispute:${id}` } })
    expect(await handleEvent(db, fake.provider, event.id, later(DAY + MINUTE))).toBe('done')
  })
})
