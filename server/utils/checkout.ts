import type { OrderAttention, Prisma, PrismaClient } from '../../prisma/generated/client'
import { getSaleNumber, getSchedule, HOLD_MINUTES } from '../../shared/utils/sales'
import { planAccountNotices } from './account-notices'
import { isBookable } from './doulas'
import { getAccessEnd } from './enrollments'
import type { PaymentProvider, PaymentState } from './payments/provider'
import { countTaken, lockCohort } from './cohort-places'
import { forgetCard } from './cards'
import { lockSale, recordSale } from './sale-journal'
import { alertAdmins, planSaleNotice } from './sale-notices'
import { getZoneCountry } from './zone-country'

const HOLD = HOLD_MINUTES * 60_000
type Tx = Prisma.TransactionClient
export type StartResult = { status: 'open', url: string } | { status: 'unknown' | 'expired' | 'paid' | 'cohort-full' | 'unavailable' | 'busy' | 'card-consent' }

interface Attempt { id: string, url: string | null, amountCents: number, currency: string, orderId: string, saveMethod: boolean, expiresAt: Date, email: string | null, methodRef: string | null }
/** Une page ouverte sans adresse après une minute : l'appel au prestataire a échoué. Personne n'a reçu cette page, une autre la remplace. */
const STUCK = 60_000

/** Une page de paiement déjà ouverte ressert : deux onglets ou deux clics ne paient pas deux fois. */
async function openAttempt(tx: Tx, payment: { id: string, amountCents: number, currency: string, orderId: string }, card: Pick<Attempt, 'saveMethod' | 'email' | 'methodRef'>, now: Date): Promise<Attempt | null> {
  const { id: paymentId, ...money } = payment
  const open = await tx.paymentAttempt.findFirst({ where: { paymentId, status: 'OPEN' } })
  // Un prélèvement est en route : son résultat d'abord
  if (open?.kind === 'CHARGE') return null
  if (open && open.expiresAt > now && (open.url || now.getTime() - open.createdAt.getTime() < STUCK)) return { ...money, ...card, id: open.id, url: open.url, expiresAt: open.expiresAt }
  // Peut-être payée à la dernière seconde : la vérification régulière demande d'abord au prestataire
  if (open?.providerId) return null
  if (open) await tx.paymentAttempt.update({ where: { id: open.id }, data: { status: 'EXPIRED' } })
  const { id, expiresAt } = await tx.paymentAttempt.create({ data: { paymentId, kind: 'CHECKOUT', expiresAt: new Date(now.getTime() + HOLD), createdAt: now } })
  return { ...money, ...card, id, url: null, expiresAt }
}

/** Ouvre la page du prestataire, hors de toute transaction : une réponse lente ne bloque pas la base. */
async function openPage(db: PrismaClient, provider: PaymentProvider, attempt: Attempt, siteUrl: string, path: string): Promise<StartResult> {
  if (attempt.url) return { status: 'open', url: attempt.url }
  const { providerId, url } = await provider.createPayment({
    reference: attempt.id, amountCents: attempt.amountCents, currency: attempt.currency, label: getSaleNumber(attempt.orderId), saveMethod: attempt.saveMethod, email: attempt.email, methodRef: attempt.methodRef,
    returnUrl: `${siteUrl}${path}?retour=ok`, cancelUrl: `${siteUrl}${path}?retour=non`, expiresAt: attempt.expiresAt,
  })
  await db.paymentAttempt.update({ where: { id: attempt.id }, data: { providerId, url } })
  return { status: 'open', url }
}

/** Demande au prestataire où en est un essai resté ouvert, puis l'enregistre. */
export async function refreshAttempt(db: PrismaClient, provider: PaymentProvider, attemptId: string, now = new Date()): Promise<void> {
  const attempt = await db.paymentAttempt.findUnique({ where: { id: attemptId } })
  if (attempt?.status !== 'OPEN') return
  const state = attempt.providerId ? await provider.readPayment(attempt.providerId) : null
  if (state) return void await applyPayment(db, state, now)
  if (attempt.expiresAt <= now) await db.$transaction(tx => expireAttempt(tx, attemptId, now))
}
const findOpenAttempt = (db: PrismaClient, where: Prisma.PaymentWhereInput) => db.paymentAttempt.findFirst({ where: { status: 'OPEN', kind: 'CHECKOUT', payment: where }, select: { id: true, expiresAt: true } })

/** La mère accepte les conditions et paie sa proposition. Tout vient de la base : la page n'envoie ni prix, ni offre. */
export async function startProposal(db: PrismaClient, provider: PaymentProvider, proposalId: string, accepted: { terms: string, charter: string, card: boolean }, siteUrl: string, now = new Date()): Promise<StartResult> {
  const old = await findOpenAttempt(db, { order: { proposalId } })
  if (old && old.expiresAt <= now) await refreshAttempt(db, provider, old.id, now)
  const result = await db.$transaction(async (tx): Promise<Attempt | StartResult> => {
    await lockSale(tx, { proposalId })
    const proposal = await tx.proposal.findUnique({ where: { id: proposalId }, include: { call: { select: { email: true } } } })
    if (!proposal) return { status: 'unknown' }
    if (proposal.status !== 'SENT') return { status: proposal.status === 'ACCEPTED' ? 'paid' : 'unavailable' }
    if (proposal.expiresAt <= now) return { status: 'expired' }
    // En trois fois, la carte est gardée : cela demande un accord à part
    if (proposal.installmentCount > 1 && !accepted.card) return { status: 'card-consent' }
    const known = await tx.order.findFirst({ where: { proposalId, status: { not: 'CANCELLED' } }, select: { id: true, attention: true } })
    // Payée, mais bloquée : l'administrateur décide d'abord
    if (known?.attention) return { status: 'unavailable' }
    if (known) await lockSale(tx, { orderId: known.id })

    let doulaId = proposal.callDoulaId
    if (proposal.cohortId) {
      const cohort = await lockCohort(tx, proposal.cohortId)
      doulaId = cohort.doulaId
      if (cohort.startsAt <= now || !await tx.user.count({ where: { id: doulaId, staffStatus: 'ACTIVE' } })) return { status: 'unavailable' }
      if (await countTaken(tx, cohort.id, now, known?.id) >= cohort.capacity) return { status: 'cohort-full' }
    }
    else if (!await isBookable(tx, doulaId)) return { status: 'unavailable' }

    const { offerId, cohortId, callDoulaId, priceCents, currency, installmentCount, includedAppointments, accessMonths } = proposal
    const proof = { termsVersion: accepted.terms, charterVersion: accepted.charter, termsAcceptedAt: now, cardAcceptedAt: installmentCount > 1 ? now : null }
    const { id: orderId } = known ?? await tx.order.create({ data: {
      ...proof, proposalId, offerId, cohortId, callDoulaId, doulaId, totalCents: priceCents, currency, installmentCount, includedAppointments, accessMonths,
      createdAt: now,
      payments: { create: getSchedule(priceCents, installmentCount, now).map((item, index) => ({ ...item, currency, installmentNumber: index + 1 })) },
    }, select: { id: true } })
    const first = await tx.payment.findUniqueOrThrow({ where: { orderId_installmentNumber: { orderId, installmentNumber: 1 } }, select: { id: true, amountCents: true, currency: true, orderId: true } })
    const attempt = await openAttempt(tx, first, { saveMethod: installmentCount > 1, email: proposal.call?.email ?? null, methodRef: null }, now)
    if (!attempt) return { status: 'busy' }
    // La place est gardée autant de temps que la page de paiement, jamais plus
    await tx.order.update({ where: { id: orderId }, data: { ...proof, doulaId, heldUntil: cohortId ? attempt.expiresAt : null } })
    if (!attempt.url) await recordSale(tx, { proposalId, orderId, actor: 'MOTHER', action: 'payment_started', amountCents: first.amountCents, installment: 1 }, now)
    return attempt
  })
  return 'id' in result ? openPage(db, provider, result, siteUrl, '/proposition') : result
}

/** Une mère connectée paie elle-même une échéance en retard. La carte utilisée sert aussi aux suivantes. */
export async function startInstallment(db: PrismaClient, provider: PaymentProvider, userId: string, paymentId: string, siteUrl: string, now = new Date()): Promise<StartResult> {
  const old = await findOpenAttempt(db, { id: paymentId, order: { userId } })
  if (old && old.expiresAt <= now) await refreshAttempt(db, provider, old.id, now)
  const result = await db.$transaction(async (tx): Promise<Attempt | StartResult> => {
    const found = await tx.payment.findFirst({ where: { id: paymentId, order: { userId } }, select: { orderId: true, order: { select: { proposalId: true } } } })
    if (!found) return { status: 'unknown' }
    await lockSale(tx, { proposalId: found.order.proposalId, orderId: found.orderId })
    const { providerMethodId, user } = await tx.order.findUniqueOrThrow({ where: { id: found.orderId }, select: { providerMethodId: true, user: { select: { email: true } } } })
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { id: true, amountCents: true, currency: true, orderId: true, status: true, installmentNumber: true } })
    if (payment.status !== 'FAILED') return { status: payment.status === 'PAID' ? 'paid' : 'unavailable' }
    const { status: _, installmentNumber, ...money } = payment
    // Dernière échéance : plus rien à débiter ensuite, la carte n'est pas gardée
    const saveMethod = await tx.payment.count({ where: { orderId: found.orderId, status: 'PENDING' } }) > 0
    const attempt = await openAttempt(tx, money, { saveMethod, email: user?.email ?? null, methodRef: providerMethodId }, now)
    if (!attempt) return { status: 'busy' }
    if (!attempt.url) await recordSale(tx, { proposalId: found.order.proposalId, orderId: found.orderId, actor: 'MOTHER', action: 'payment_started', amountCents: payment.amountCents, installment: installmentNumber }, now)
    return attempt
  })
  return 'id' in result ? openPage(db, provider, result, siteUrl, '/espace/achats') : result
}

async function expireAttempt(tx: Tx, id: string, now: Date): Promise<void> {
  const { count } = await tx.paymentAttempt.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'EXPIRED' } })
  if (!count) return
  const { payment } = await tx.paymentAttempt.findUniqueOrThrow({ where: { id }, select: { payment: { select: { orderId: true, amountCents: true, installmentNumber: true, order: { select: { proposalId: true, status: true } } } } } })
  // Page abandonnée : la place se libère
  if (payment.order.status === 'PENDING') await tx.order.update({ where: { id: payment.orderId }, data: { heldUntil: null } })
  await recordSale(tx, { proposalId: payment.order.proposalId, orderId: payment.orderId, actor: 'SYSTEM', action: 'payment_expired', amountCents: payment.amountCents, installment: payment.installmentNumber }, now)
}

export type Applied = 'unknown' | 'waiting' | 'done' | 'already' | 'attention'

/**
 * Enregistre ce que dit le prestataire. Seule façon de marquer une échéance payée et d'ouvrir un accès. Appelée par la
 * notification, la vérification régulière et le prélèvement : dans tous les ordres, et autant de fois qu'on veut.
 */
export function applyPayment(db: PrismaClient, state: PaymentState, now = new Date()): Promise<Applied> {
  return db.$transaction(async (tx) => {
    if (!/^[\da-f-]{36}$/.test(state.reference)) return 'unknown'
    const found = await tx.paymentAttempt.findUnique({ where: { id: state.reference }, select: { payment: { select: { orderId: true, order: { select: { proposalId: true } } } } } })
    if (!found) return 'unknown'
    const { orderId, order: { proposalId } } = found.payment
    await lockSale(tx, { proposalId, orderId })
    const { payment, ...attempt } = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: state.reference }, include: { payment: true } })
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
    // Un autre paiement qui citerait le même essai
    if (attempt.providerId && state.providerId && attempt.providerId !== state.providerId) return 'unknown'
    if (state.status === 'open') return 'waiting'
    if (attempt.status === 'PAID') return 'already'
    const about = { proposalId, orderId, actor: 'SYSTEM', amountCents: payment.amountCents, installment: payment.installmentNumber } as const
    const stop = async (attention: OrderAttention): Promise<Applied> => {
      await tx.order.update({ where: { id: orderId }, data: { attention, heldUntil: null } })
      await recordSale(tx, { ...about, action: 'attention' }, now)
      await alertAdmins(tx, now)
      return 'attention'
    }

    if (state.status === 'expired') {
      await expireAttempt(tx, attempt.id, now)
      return 'done'
    }
    if (state.status === 'failed') {
      if (attempt.status !== 'OPEN') return 'already'
      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'FAILED', providerId: state.providerId } })
      await recordSale(tx, { ...about, action: 'payment_failed' }, now)
      if (attempt.kind === 'CHARGE' && payment.status === 'PENDING') {
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failedAt: now, failure: state.failure ?? 'DECLINED' } })
        await planSaleNotice(tx, { key: `failed:${payment.id}`, kind: state.failure === 'AUTHENTICATION' ? 'INSTALLMENT_CONFIRM' : 'INSTALLMENT_FAILED', orderId, paymentId: payment.id }, now)
      }
      return 'done'
    }

    // Payé. Le montant et la devise doivent être ceux de la base, au centime.
    await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: 'PAID', providerId: state.providerId } })
    if (state.amountCents !== payment.amountCents || state.currency !== payment.currency || !state.paymentRef) return stop('MISMATCH')
    if (payment.status === 'PAID') return stop('PAID_TWICE')
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'PAID', paidAt: now, failure: null, providerPaymentId: state.paymentRef } })
    await recordSale(tx, { ...about, action: 'payment_received' }, now)

    // Vente arrêtée pendant le paiement : l'argent est là, mais plus rien ne doit s'ouvrir
    if (order.status === 'CANCELLED' || payment.status === 'CANCELLED') {
      await forgetCard(tx, state.methodRef)
      // Compte supprimé : plus personne à qui écrire, le message s'annule tout seul
      await planSaleNotice(tx, { key: `problem:${orderId}`, kind: 'PROBLEM', orderId, proposalId, paymentId: payment.id }, now)
      return stop(!order.userId && payment.installmentNumber > 1 ? 'ACCOUNT_DELETED' : 'OFFER_CANCELLED')
    }
    if (state.methodRef) {
      if (order.providerMethodId !== state.methodRef) await forgetCard(tx, order.providerMethodId)
      await tx.order.update({ where: { id: orderId }, data: { providerMethodId: state.methodRef } })
    }
    if (payment.installmentNumber === 1) {
      const refusal = await openAccess(tx, order, payment.id, now)
      if (refusal) {
        // Aucun prélèvement ne suivra. La mère reçoit un message, et l'administrateur prépare le remboursement.
        await tx.payment.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'CANCELLED' } })
        await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED', providerMethodId: null } })
        await forgetCard(tx, state.methodRef)
        if (proposalId) await tx.proposal.update({ where: { id: proposalId }, data: { status: 'CANCELLED' } })
        await planSaleNotice(tx, { key: `problem:${orderId}`, kind: 'PROBLEM', orderId, proposalId, paymentId: payment.id }, now)
        return stop(refusal)
      }
    }
    else await planSaleNotice(tx, { key: `receipt:${payment.id}`, kind: 'RECEIPT', orderId, paymentId: payment.id }, now)

    const left = await tx.payment.groupBy({ by: ['status'], where: { orderId }, _count: true })
    const has = (status: string) => left.some(row => row.status === status)
    const isOver = !has('PENDING') && !has('FAILED')
    // Tout est payé : la carte ne sert plus à rien, elle s'efface
    if (isOver) await forgetCard(tx, state.methodRef ?? order.providerMethodId)
    await tx.order.update({ where: { id: orderId }, data: { status: isOver ? 'PAID' : 'PARTIALLY_PAID', heldUntil: null, ...isOver && { providerMethodId: null } } })
    if (!has('FAILED')) {
      const { count } = await tx.enrollment.updateMany({ where: { orderId, status: 'SUSPENDED' }, data: { status: 'ACTIVE' } })
      if (count) await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: 'access_resumed' }, now)
    }
    return 'done'
  }, { timeout: 15_000 })
}

/** Premier paiement reçu : crée le compte s'il manque, et ouvre l'accès. Renvoie la raison si c'est devenu impossible. */
async function openAccess(tx: Tx, order: Prisma.OrderGetPayload<object>, paymentId: string, now: Date): Promise<OrderAttention | null> {
  const { id: orderId, proposalId, offerId, cohortId, includedAppointments, accessMonths } = order
  const proposal = proposalId ? await tx.proposal.findUnique({ where: { id: proposalId }, include: { call: true } }) : null
  if (!proposal?.call) return 'ACCOUNT_DELETED'
  let doulaId = proposal.callDoulaId, cohortEndsAt: Date | null = null
  if (cohortId) {
    // Relu sous le verrou : le groupe a pu changer de doula, ou se remplir après la fin des trente minutes
    const cohort = await lockCohort(tx, cohortId)
    if (await countTaken(tx, cohortId, now, orderId) >= cohort.capacity) return 'COHORT_FULL'
    doulaId = cohort.doulaId
    cohortEndsAt = cohort.endsAt
  }
  else {
    // Doula arrêtée pendant le paiement. Son compte est verrouillé : un arrêt en cours attend, ou est vu ici.
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${doulaId}::uuid FOR SHARE`
    if (!await tx.user.count({ where: { id: doulaId, staffStatus: 'ACTIVE' } })) return 'OFFER_CANCELLED'
  }
  const { email, firstName, timezone, id: callId, userId } = proposal.call
  // Un compte peut déjà exister : l'achat s'y ajoute, et rien ne le dit avant la connexion
  if (!userId) await tx.user.createMany({ data: [{ email, firstName, timezone, role: 'MOTHER', country: getZoneCountry(timezone) }], skipDuplicates: true })
  const user = await tx.user.findUniqueOrThrow({ where: userId ? { id: userId } : { email }, select: { id: true, role: true } })
  if (user.role !== 'MOTHER') return 'NOT_ELIGIBLE'
  if (cohortId && await tx.enrollment.count({ where: { userId: user.id, cohortId } })) return 'NOT_ELIGIBLE'
  await tx.discoveryCall.update({ where: { id: callId }, data: { userId: user.id } })
  await tx.enrollment.create({ data: {
    userId: user.id, offerId, cohortId, doulaId, orderId, includedAppointments, startsAt: now,
    endsAt: getAccessEnd({ accessMonths, purchasedAt: now, cohortEndsAt }),
  } })
  await tx.order.update({ where: { id: orderId }, data: { userId: user.id, doulaId } })
  // Les échéances se comptent à partir du paiement, pas de l'ouverture de la page
  const schedule = getSchedule(order.totalCents, order.installmentCount, now)
  for (const [index, { dueAt }] of schedule.entries()) await tx.payment.updateMany({ where: { orderId, installmentNumber: index + 1 }, data: { dueAt } })
  await tx.proposal.update({ where: { id: proposal.id }, data: { status: 'ACCEPTED' } })
  await planSaleNotice(tx, { key: `welcome:${orderId}`, kind: 'WELCOME', orderId, paymentId }, now)
  await planAccountNotices(tx, 'WORK_GIVEN', [doulaId], null, now)
  await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: 'access_opened' }, now)
  return null
}
