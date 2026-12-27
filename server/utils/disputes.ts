import type { DisputeStatus, Prisma, PrismaClient } from '../../prisma/generated/client'
import { planAccountNotices } from './account-notices'
import { cancelUpcoming } from './appointments'
import { delayInstallments } from './pause'
import type { DisputeState } from './payments/provider'
import { stopInstallments } from './refunds'
import { lockSale, recordSale } from './sale-journal'

/** Contestation sans fin heureuse : aucun autre prélèvement ne part sur cette vente. */
export const UNSETTLED = ['INQUIRY', 'NEEDS_RESPONSE', 'UNDER_REVIEW', 'LOST'] satisfies DisputeStatus[]
/** À ajouter à toute requête qui cherche un prélèvement. */
export const NOT_DISPUTED = { payments: { none: { disputes: { some: { status: { in: [...UNSETTLED] } } } } } } satisfies Prisma.OrderWhereInput

/**
 * Enregistre une contestation. L'accès, les données et la doula ne changent pas, même si elle est perdue :
 * l'administrateur décide, avec closeAfterDispute().
 * Faux : le paiement contesté n'est pas encore connu ici.
 */
export function applyDispute(db: PrismaClient, { id, paymentRef, status, amountCents, currency, dueAt }: DisputeState, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const payment = paymentRef ? await tx.payment.findUnique({ where: { providerPaymentId: paymentRef }, select: { id: true, orderId: true, installmentNumber: true, order: { select: { proposalId: true } } } }) : null
    if (!payment) return false
    const { orderId, installmentNumber: installment, order: { proposalId } } = payment
    await lockSale(tx, { proposalId, orderId })
    const old = await tx.dispute.findUnique({ where: { providerDisputeId: id } })
    if (old?.status === status && old.dueAt?.getTime() === dueAt?.getTime()) return true
    await tx.dispute.upsert({ where: { providerDisputeId: id }, create: { paymentId: payment.id, providerDisputeId: id, status, amountCents, currency, dueAt, createdAt: now }, update: { status, amountCents, dueAt } })
    if (old?.status === status) return true
    const isWaiting = status === 'NEEDS_RESPONSE' || status === 'INQUIRY'
    const action = isWaiting ? 'dispute_opened' : status === 'WON' ? 'dispute_won' : status === 'LOST' ? 'dispute_lost' : status === 'CLOSED' ? 'dispute_closed' : 'dispute_reviewed'
    await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action, amountCents, installment }, now)
    // Terminée sans perte : les échéances retenues repartent, avec une nouvelle annonce et leur mois d'écart
    if (status === 'WON' || status === 'CLOSED') await delayInstallments(tx, orderId, 0, now)
    // Une réponse envoyée se suit toute seule. Une ouverture ou une décision demande un regard.
    if (status === 'UNDER_REVIEW') return true
    await tx.order.update({ where: { id: orderId }, data: { attention: 'DISPUTED' } })
    const admins = await tx.user.findMany({ where: { role: 'ADMIN', staffStatus: 'ACTIVE' }, select: { id: true } })
    await planAccountNotices(tx, isWaiting ? 'SALE_DISPUTED' : 'SALE_ATTENTION', admins.map(admin => admin.id), null, now)
    return true
  })
}

/** Une contestation perdue, et un accès encore ouvert : l'administrateur peut le fermer. Pendant la contestation, jamais. */
export const canCloseAfter = ({ access, disputes }: { access: string | null, disputes: { status: DisputeStatus }[] }) =>
  access !== null && access !== 'ENDED' && disputes.some(({ status }) => status === 'LOST')

/**
 * L'administrateur ferme l'accès après une contestation perdue. Rien n'est effacé : elle garde son compte, ses échanges et ses
 * plans. Faux : déjà fermé, ou aucune contestation perdue.
 */
export function closeAfterDispute(db: PrismaClient, adminId: string, orderId: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const found = await tx.order.findUnique({ where: { id: orderId }, select: { proposalId: true } })
    if (!found) return false
    const { proposalId } = found, about = { proposalId, orderId, actor: 'ADMIN', actorId: adminId } as const
    await lockSale(tx, { proposalId, orderId })
    const { enrollment, payments } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { enrollment: { select: { id: true, status: true } }, payments: { select: { disputes: { select: { status: true } } } } } })
    if (!enrollment || !canCloseAfter({ access: enrollment.status, disputes: payments.flatMap(({ disputes }) => disputes) })) return false
    await stopInstallments(tx, orderId, about, now)
    await cancelUpcoming(tx, enrollment.id, now)
    await tx.enrollment.update({ where: { id: enrollment.id }, data: { status: 'ENDED' } })
    await recordSale(tx, { ...about, action: 'access_ended' }, now)
    await tx.order.updateMany({ where: { id: orderId, attention: 'DISPUTED' }, data: { attention: null } })
    return true
  })
}
