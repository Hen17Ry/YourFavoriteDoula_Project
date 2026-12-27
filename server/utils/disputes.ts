import type { DisputeStatus, Prisma, PrismaClient } from '../../prisma/generated/client'
import { planAccountNotices } from './account-notices'
import { delayInstallments } from './pause'
import type { DisputeState } from './payments/provider'
import { lockSale, recordSale } from './sale-journal'

/** Contestation sans fin heureuse : aucun autre prélèvement ne part sur cette vente. */
export const UNSETTLED = ['INQUIRY', 'NEEDS_RESPONSE', 'UNDER_REVIEW', 'LOST'] satisfies DisputeStatus[]
/** À ajouter à toute requête qui cherche un prélèvement. */
export const NOT_DISPUTED = { payments: { none: { disputes: { some: { status: { in: [...UNSETTLED] } } } } } } satisfies Prisma.OrderWhereInput

/**
 * Enregistre une contestation. L'accès, les données et la doula ne changent pas : la règle reste à décider (docs/stripe.md).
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
