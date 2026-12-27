import type { Prisma, PrismaClient, RefundReason } from '../../prisma/generated/client'
import { randomUUID } from 'node:crypto'
import { cancelUpcoming } from './appointments'
import { forgetCard } from './cards'
import type { PaymentProvider, RefundState } from './payments/provider'
import { lockSale, recordSale } from './sale-journal'
import { alertAdmins, planSaleNotice } from './sale-notices'

const PAYMENTS = { orderBy: { installmentNumber: 'desc' }, select: { id: true, amountCents: true, currency: true, status: true, refunds: { select: { amountCents: true, status: true } }, disputes: { select: { status: true } } } } satisfies Prisma.Order$paymentsArgs
type Row = Prisma.PaymentGetPayload<typeof PAYMENTS>

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
/** Ce qui est rendu, ou en route. Un remboursement refusé par le prestataire ne compte pas. */
export const getRefunded = ({ refunds }: Pick<Row, 'refunds'>) => sum(refunds.filter(refund => refund.status !== 'FAILED').map(refund => refund.amountCents))
/** La banque a déjà repris l'argent, ou décide en ce moment. Rembourser en plus le rendrait deux fois. */
const TAKEN_BACK = ['NEEDS_RESPONSE', 'UNDER_REVIEW', 'LOST']
/** Ce qui reste à rendre sur une échéance payée. */
export const getRefundable = (payment: Pick<Row, 'status' | 'amountCents' | 'refunds' | 'disputes'>) =>
  payment.status === 'PAID' && !payment.disputes.some(({ status }) => TAKEN_BACK.includes(status)) ? payment.amountCents - getRefunded(payment) : 0

export type RefundResult = { status: 'done', isFull: boolean, ids: string[] } | { status: 'unknown' | 'too-high' | 'changed' }

/**
 * Enregistre un remboursement, de la dernière échéance payée à la première. `expected` : ce qui restait à rendre à
 * l'écran. Deux clics, ou deux administrateurs : le second reçoit « changed ». La base refuse aussi tout dépassement.
 */
export function requestRefund(db: PrismaClient, adminId: string, orderId: string, { amountCents, reason, expected }: { amountCents: number, reason: RefundReason, expected: number }, now = new Date()): Promise<RefundResult> {
  return db.$transaction(async (tx) => {
    const found = await tx.order.findUnique({ where: { id: orderId }, select: { proposalId: true } })
    if (!found) return { status: 'unknown' }
    const { proposalId } = found
    await lockSale(tx, { proposalId, orderId })
    const { payments, currency } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { currency: true, payments: PAYMENTS } })
    const refundable = sum(payments.map(getRefundable))
    if (refundable !== expected) return { status: 'changed' }
    if (amountCents <= 0 || amountCents > refundable) return { status: 'too-high' }

    const requestId = randomUUID(), ids: string[] = []
    let left = amountCents
    for (const payment of payments) {
      const part = Math.min(left, getRefundable(payment))
      if (part <= 0) continue
      ids.push((await tx.refund.create({ data: { paymentId: payment.id, requestId, amountCents: part, currency, reason, createdAt: now }, select: { id: true } })).id)
      left -= part
    }
    const about = { proposalId, orderId, actor: 'ADMIN', actorId: adminId } as const
    await recordSale(tx, { ...about, action: 'refund_requested', amountCents }, now)
    const isFull = amountCents === refundable
    // Tout est rendu : plus aucun prélèvement, tout de suite. L'accès, lui, attend la confirmation du prestataire.
    if (isFull) await stopInstallments(tx, orderId, about, now)
    return { status: 'done', isFull, ids }
  })
}

/** Les échéances pas encore payées ne seront plus jamais demandées, et la carte est oubliée. */
export async function stopInstallments(tx: Prisma.TransactionClient, orderId: string, about: { proposalId: string | null, actor: 'ADMIN' | 'MOTHER' | 'SYSTEM', actorId?: string }, now: Date): Promise<number> {
  const { count } = await tx.payment.updateMany({ where: { orderId, status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'CANCELLED' } })
  const { providerMethodId } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { providerMethodId: true } })
  await forgetCard(tx, providerMethodId)
  await tx.order.update({ where: { id: orderId }, data: { providerMethodId: null, heldUntil: null } })
  await tx.cardChange.updateMany({ where: { orderId, status: 'OPEN' }, data: { status: 'EXPIRED' } })
  if (count) await recordSale(tx, { ...about, orderId, action: 'installments_stopped' }, now)
  return count
}

/** Envoie un remboursement au prestataire, ou relit celui qui est en route. Rejoué autant de fois qu'il faut : jamais deux remboursements. */
export async function sendRefund(db: PrismaClient, provider: PaymentProvider, id: string, now = new Date()): Promise<void> {
  const refund = await db.refund.findUnique({ where: { id }, include: { payment: { select: { providerPaymentId: true } } } })
  if (refund?.status !== 'PENDING' || !refund.payment.providerPaymentId) return
  const state = await provider.refund({ key: id, paymentRef: refund.payment.providerPaymentId, amountCents: refund.amountCents, currency: refund.currency, knownId: refund.providerRefundId })
  await applyRefund(db, id, state, now)
}

/**
 * Enregistre ce que dit le prestataire d'un remboursement. Une banque peut le refuser des jours après l'avoir accepté :
 * « réussi » peut donc encore devenir « refusé ».
 */
export async function applyRefund(db: PrismaClient, id: string, { id: providerRefundId, status }: RefundState, now = new Date()): Promise<void> {
  const known = await db.refund.findUnique({ where: { id }, select: { payment: { select: { orderId: true, installmentNumber: true, order: { select: { proposalId: true } } } } } })
  if (!known) return
  const { orderId, order: { proposalId }, installmentNumber } = known.payment
  await db.$transaction(async (tx) => {
    await lockSale(tx, { proposalId, orderId })
    const refund = await tx.refund.findUniqueOrThrow({ where: { id } })
    if (status === 'pending') {
      // Gardé tout de suite : la prochaine fois, ce remboursement-là est relu, jamais redemandé
      if (refund.status === 'PENDING' && providerRefundId) await tx.refund.update({ where: { id }, data: { providerRefundId } })
      return
    }
    const next = status === 'succeeded' ? 'SUCCEEDED' : 'FAILED'
    if (refund.status === next || refund.status === 'FAILED') return
    await tx.refund.update({ where: { id }, data: { status: next, ...providerRefundId && { providerRefundId } } })
    await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: next === 'SUCCEEDED' ? 'refund_done' : 'refund_failed', amountCents: refund.amountCents, installment: installmentNumber }, now)
    if (next === 'FAILED') {
      await tx.order.update({ where: { id: orderId }, data: { attention: 'REFUND_FAILED' } })
      await alertAdmins(tx, now)
      return
    }
    await endIfRefunded(tx, { orderId, proposalId }, now)
    // Un seul e-mail, quand toute la demande est faite
    const all = await tx.refund.findMany({ where: { requestId: refund.requestId }, select: { status: true, amountCents: true } })
    if (all.every(row => row.status === 'SUCCEEDED')) await planSaleNotice(tx, { key: `refunded:${refund.requestId}`, kind: 'REFUNDED', orderId, proposalId, amountCents: sum(all.map(row => row.amountCents)) }, now)
  })
}

/** Tout l'argent est vraiment rendu, ou repris par la banque : l'accès se ferme et le cas est réglé. */
async function endIfRefunded(tx: Prisma.TransactionClient, about: { orderId: string, proposalId: string | null }, now: Date): Promise<void> {
  const { orderId } = about
  const { payments } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { payments: PAYMENTS } })
  const isLeft = payments.some(({ status, amountCents, refunds, disputes }) => status === 'PENDING' || status === 'FAILED'
    || (status === 'PAID' && !disputes.some(dispute => dispute.status === 'LOST') && amountCents > sum(refunds.filter(refund => refund.status === 'SUCCEEDED').map(refund => refund.amountCents))))
  if (isLeft) return
  const enrollment = await tx.enrollment.findFirst({ where: { orderId, status: { not: 'ENDED' } }, select: { id: true } })
  if (enrollment) {
    await cancelUpcoming(tx, enrollment.id, now)
    await tx.enrollment.update({ where: { id: enrollment.id }, data: { status: 'ENDED' } })
    await recordSale(tx, { ...about, actor: 'SYSTEM', action: 'access_ended' }, now)
  }
  await tx.order.updateMany({ where: { id: orderId, attention: { not: 'DISPUTED' } }, data: { attention: null } })
}
