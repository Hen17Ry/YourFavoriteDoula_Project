import type { Prisma, PrismaClient, RefundReason } from '../../prisma/generated/client'
import { randomUUID } from 'node:crypto'
import type { PaymentProvider } from './payments/provider'
import { lockSale, recordSale } from './sale-journal'
import { alertAdmins, planSaleNotice } from './sale-notices'

const PAYMENTS = { orderBy: { installmentNumber: 'desc' }, select: { id: true, amountCents: true, currency: true, status: true, refunds: { select: { amountCents: true, status: true } } } } satisfies Prisma.Order$paymentsArgs
type Row = Prisma.PaymentGetPayload<typeof PAYMENTS>

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
/** Ce qui reste à rendre sur une échéance payée. Un remboursement refusé par le prestataire ne compte pas. */
export const getRefundable = ({ status, amountCents, refunds }: Pick<Row, 'status' | 'amountCents' | 'refunds'>) =>
  status === 'PAID' ? amountCents - sum(refunds.filter(refund => refund.status !== 'FAILED').map(refund => refund.amountCents)) : 0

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
    const { payments, currency, attention } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { currency: true, attention: true, payments: PAYMENTS } })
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
    if (isFull) {
      // Tout est rendu : plus d'accès, plus de prélèvement
      await stopInstallments(tx, orderId, about, now)
      const enrollment = await tx.enrollment.findFirst({ where: { orderId, status: { not: 'ENDED' } }, select: { id: true } })
      if (enrollment) {
        await tx.enrollment.update({ where: { id: enrollment.id }, data: { status: 'ENDED' } })
        await tx.appointment.updateMany({ where: { enrollmentId: enrollment.id, status: 'SCHEDULED', startsAt: { gt: now } }, data: { status: 'CANCELLED' } })
        await recordSale(tx, { ...about, action: 'access_ended' }, now)
      }
      if (attention) await tx.order.update({ where: { id: orderId }, data: { attention: null } })
    }
    return { status: 'done', isFull, ids }
  })
}

/** Les échéances pas encore payées ne seront plus jamais demandées, et la carte est oubliée. */
export async function stopInstallments(tx: Prisma.TransactionClient, orderId: string, about: { proposalId: string | null, actor: 'ADMIN' | 'MOTHER' | 'SYSTEM', actorId?: string }, now: Date): Promise<number> {
  const { count } = await tx.payment.updateMany({ where: { orderId, status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'CANCELLED' } })
  await tx.order.update({ where: { id: orderId }, data: { providerMethodId: null, heldUntil: null } })
  if (count) await recordSale(tx, { ...about, orderId, action: 'installments_stopped' }, now)
  return count
}

/** Envoie un remboursement au prestataire. Rejoué autant de fois qu'il faut : sa clé empêche d'en faire deux. */
export async function sendRefund(db: PrismaClient, provider: PaymentProvider, id: string, now = new Date()): Promise<void> {
  const refund = await db.refund.findUnique({ where: { id }, include: { payment: { select: { providerPaymentId: true, installmentNumber: true, orderId: true, order: { select: { proposalId: true } } } } } })
  if (refund?.status !== 'PENDING' || !refund.payment.providerPaymentId) return
  const { id: providerRefundId, status } = await provider.refund({ key: id, paymentRef: refund.payment.providerPaymentId, amountCents: refund.amountCents, currency: refund.currency })
  if (status === 'pending') return
  const { orderId, order: { proposalId }, installmentNumber } = refund.payment
  await db.$transaction(async (tx) => {
    await lockSale(tx, { proposalId, orderId })
    const { count } = await tx.refund.updateMany({ where: { id, status: 'PENDING' }, data: { status: status === 'succeeded' ? 'SUCCEEDED' : 'FAILED', providerRefundId } })
    if (!count) return
    await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: status === 'succeeded' ? 'refund_done' : 'refund_failed', amountCents: refund.amountCents, installment: installmentNumber }, now)
    if (status === 'failed') {
      await tx.order.update({ where: { id: orderId }, data: { attention: 'REFUND_FAILED' } })
      await alertAdmins(tx, now)
      return
    }
    // Un seul e-mail, quand toute la demande est faite
    const all = await tx.refund.findMany({ where: { requestId: refund.requestId }, select: { status: true, amountCents: true } })
    if (all.every(row => row.status === 'SUCCEEDED')) await planSaleNotice(tx, { key: `refunded:${refund.requestId}`, kind: 'REFUNDED', orderId, proposalId, amountCents: sum(all.map(row => row.amountCents)) }, now)
  })
}
