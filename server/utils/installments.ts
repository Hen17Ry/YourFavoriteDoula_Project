import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getSaleNumber, GRACE_DAYS, NOTICE_DAYS, REMINDER_DAYS } from '../../shared/utils/sales'
import { applyPayment, refreshAttempt } from './checkout'
import { eraseCard, refreshCard } from './cards'
import { NOT_DISPUTED, UNSETTLED } from './disputes'
import { findWaitingEvents, handleEvent } from './payment-events'
import type { PaymentProvider } from './payments/provider'
import { isPaused, NOT_PAUSED } from './pause'
import { sendRefund } from './refunds'
import { lockSale, recordSale } from './sale-journal'
import { planSaleNotice } from './sale-notices'
import { logSecurity } from './security-log'

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE
/** Au plus tôt deux jours après l'annonce, même si l'annonce est partie en retard. */
const MIN_NOTICE = 2 * DAY
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY)

/** Une vente en panne n'arrête pas les autres : elle repasse à la minute suivante. */
async function each(rows: { id: string }[], work: (id: string) => Promise<unknown>): Promise<void> {
  for (const { id } of rows) {
    try {
      await work(id)
    }
    catch {
      // Sans le message : il peut contenir une donnée
      logSecurity('payment_check_failed', { reason: 'retry' })
    }
  }
}

/**
 * Passage régulier du worker. Il rattrape une notification perdue, annonce et prélève les échéances, puis suit les
 * retards. Une mère en pause n'est ni prélevée, ni relancée, ni suspendue. Chaque geste est écrit une seule fois en base : relancer ce passage, ou en lancer deux, ne change rien.
 */
export async function runSales(db: PrismaClient, provider: PaymentProvider, now = new Date()): Promise<void> {
  const LIMIT = 200
  // Événements reçus et pas encore traités
  await each(await findWaitingEvents(db), id => handleEvent(db, provider, id, now))
  // 1. Essais ouverts depuis plus de deux minutes : le prestataire dit où ils en sont
  const open = { status: 'OPEN', createdAt: { lt: new Date(now.getTime() - 2 * MINUTE) } } as const
  await each(await db.paymentAttempt.findMany({ where: { ...open, kind: 'CHECKOUT' }, take: LIMIT, orderBy: { updatedAt: 'asc' }, select: { id: true } }), id => refreshAttempt(db, provider, id, now))
  // Un prélèvement déjà parti chez le prestataire est suivi jusqu'au bout, même en pause : l'argent a peut-être bougé
  await each(await db.paymentAttempt.findMany({ where: { ...open, kind: 'CHARGE' }, take: LIMIT, orderBy: { updatedAt: 'asc' }, select: { id: true } }), id => finishCharge(db, provider, id, now))
  await each(await db.cardChange.findMany({ where: { status: 'OPEN', createdAt: open.createdAt }, take: LIMIT, orderBy: { updatedAt: 'asc' }, select: { id: true } }), id => refreshCard(db, provider, id, now))
  await each((await db.forgottenCard.findMany({ take: LIMIT, orderBy: { createdAt: 'asc' } })).map(({ methodRef }) => ({ id: methodRef })), id => eraseCard(db, provider, id))
  // 2. Remboursements pas encore confirmés
  await each(await db.refund.findMany({ where: { status: 'PENDING' }, take: LIMIT, orderBy: { updatedAt: 'asc' }, select: { id: true } }), id => sendRefund(db, provider, id, now))

  // 3. Annonces, puis prélèvements. Une échéance en échec bloque les suivantes : pas deux débits d'un coup.
  const next = { status: 'PENDING', installmentNumber: { gt: 1 }, order: { status: 'PARTIALLY_PAID', user: { is: NOT_PAUSED }, payments: { none: { OR: [{ status: 'FAILED' }, { disputes: { some: { status: { in: UNSETTLED } } } }] } } } } satisfies Prisma.PaymentWhereInput
  await each(await db.payment.findMany({ where: { ...next, dueAt: { lte: ago(now, -NOTICE_DAYS) }, notices: { none: { kind: 'INSTALLMENT_SOON' } } }, take: LIMIT, select: { id: true } }), id => db.$transaction(async (tx) => {
    const { orderId } = await tx.payment.findUniqueOrThrow({ where: { id }, select: { orderId: true } })
    await planSaleNotice(tx, { key: `soon:${id}`, kind: 'INSTALLMENT_SOON', orderId, paymentId: id }, now)
  }))
  await each(await db.payment.findMany({
    where: { ...next, dueAt: { lte: now }, notices: { some: { kind: 'INSTALLMENT_SOON', createdAt: { lte: new Date(now.getTime() - MIN_NOTICE) } } }, attempts: { none: { status: 'OPEN' } } },
    take: LIMIT, orderBy: { dueAt: 'asc' }, select: { id: true },
  }), id => charge(db, provider, id, now))

  // 4. Retards : deux rappels, puis la suspension, jamais avant que le second rappel soit parti
  const [first, second] = REMINDER_DAYS
  const late = (days: number) => ({ status: 'FAILED', failedAt: { lte: ago(now, days) }, order: { user: { is: NOT_PAUSED }, status: { not: 'CANCELLED' } } }) satisfies Prisma.PaymentWhereInput
  const remind = async (days: number, kind: 'REMINDER_ONE' | 'REMINDER_TWO') => each(
    await db.payment.findMany({ where: { ...late(days), notices: { none: { kind } } }, take: LIMIT, select: { id: true } }),
    id => db.$transaction(async (tx) => {
      const { orderId } = await tx.payment.findUniqueOrThrow({ where: { id }, select: { orderId: true } })
      await planSaleNotice(tx, { key: `${kind}:${id}`, kind, orderId, paymentId: id }, now)
    }),
  )
  await remind(first, 'REMINDER_ONE')
  await remind(second, 'REMINDER_TWO')
  await each(await db.payment.findMany({
    where: { ...late(GRACE_DAYS), order: { ...late(0).order, enrollment: { is: { status: 'ACTIVE' } } }, notices: { some: { kind: 'REMINDER_TWO', createdAt: { lte: ago(now, GRACE_DAYS - second) } } } },
    take: LIMIT, select: { id: true },
  }), id => suspend(db, id, now))
}

/** Prélève une échéance annoncée. L'essai est écrit avant l'appel : coupé au milieu, il reprend avec la même clé. */
async function charge(db: PrismaClient, provider: PaymentProvider, paymentId: string, now: Date): Promise<void> {
  const attemptId = await db.$transaction(async (tx) => {
    const { orderId, order: { proposalId } } = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { orderId: true, order: { select: { proposalId: true } } } })
    await lockSale(tx, { proposalId, orderId })
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: { select: { userId: true, status: true, providerMethodId: true } } } })
    if (payment.status !== 'PENDING' || payment.order.status !== 'PARTIALLY_PAID' || !payment.order.userId || await tx.paymentAttempt.count({ where: { paymentId, status: 'OPEN' } })) return null
    if (await isPaused(tx, payment.order.userId)) return null
    // Contestée depuis la recherche : une cliente qui dit non à sa banque n'est pas débitée une fois de plus
    if (!await tx.order.count({ where: { id: orderId, ...NOT_DISPUTED } })) return null
    if (!payment.order.providerMethodId) {
      await tx.payment.update({ where: { id: paymentId }, data: { status: 'FAILED', failedAt: now, failure: 'DECLINED' } })
      await planSaleNotice(tx, { key: `failed:${paymentId}`, kind: 'INSTALLMENT_FAILED', orderId, paymentId }, now)
      await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: 'payment_failed', amountCents: payment.amountCents, installment: payment.installmentNumber }, now)
      return null
    }
    return (await tx.paymentAttempt.create({ data: { paymentId, kind: 'CHARGE', expiresAt: new Date(now.getTime() + DAY), createdAt: now }, select: { id: true } })).id
  })
  if (attemptId) await finishCharge(db, provider, attemptId, now, true)
}

async function finishCharge(db: PrismaClient, provider: PaymentProvider, attemptId: string, now: Date, isNew = false): Promise<void> {
  const { providerId, payment } = await db.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { payment: { include: { order: { select: { id: true, userId: true, providerMethodId: true } } } } } })
  if (providerId) {
    const state = await provider.readPayment(providerId)
    if (state) await applyPayment(db, state, now)
    return
  }
  const { order, amountCents, currency } = payment
  // Un essai coupé au milieu a peut-être débité : le prestataire le dit, sans rien redemander
  const known = !isNew && order.providerMethodId ? await provider.findCharge({ reference: attemptId, methodRef: order.providerMethodId }) : null
  if (!order.providerMethodId || (!known && (payment.dueAt > now || await isPaused(db, order.userId) || !await db.order.count({ where: { id: order.id, ...NOT_DISPUTED } })))) {
    // Compte supprimé, vente remboursée, contestée, reportée ou parcours en pause : rien ne part
    await db.paymentAttempt.updateMany({ where: { id: attemptId, status: 'OPEN' }, data: { status: 'EXPIRED' } })
    return
  }
  const state = known ?? await provider.chargeInstallment({ reference: attemptId, methodRef: order.providerMethodId, amountCents, currency, label: getSaleNumber(order.id) })
  await db.paymentAttempt.update({ where: { id: attemptId }, data: { providerId: state.providerId } })
  await applyPayment(db, state, now)
}

/** Seul le programme se ferme : le compte, les données et les notes restent ouverts. */
async function suspend(db: PrismaClient, paymentId: string, now: Date): Promise<void> {
  await db.$transaction(async (tx) => {
    const { orderId, order: { proposalId, userId } } = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { orderId: true, order: { select: { proposalId: true, userId: true } } } })
    await lockSale(tx, { proposalId, orderId })
    if (!await tx.payment.count({ where: { id: paymentId, status: 'FAILED' } })) return
    if (await isPaused(tx, userId)) return
    const { count } = await tx.enrollment.updateMany({ where: { orderId, status: 'ACTIVE', endsAt: { gt: now } }, data: { status: 'SUSPENDED' } })
    if (!count) return
    await planSaleNotice(tx, { key: `suspended:${paymentId}`, kind: 'SUSPENDED', orderId, paymentId }, now)
    await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: 'access_suspended' }, now)
  })
}
