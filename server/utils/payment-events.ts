import type { PrismaClient } from '../../prisma/generated/client'
import { applyCard } from './cards'
import { applyPayment } from './checkout'
import { applyDispute } from './disputes'
import type { Notification, PaymentProvider } from './payments/provider'
import { applyRefund } from './refunds'
import { lockSale, recordSale } from './sale-journal'
import { alertAdmins } from './sale-notices'
import { logSecurity } from './security-log'

type PaymentResult = Awaited<ReturnType<typeof applyPayment>>
const HOUR = 60 * 60_000
/** Un remboursement ou une contestation peut arriver avant le paiement qu'il concerne : on attend un jour, puis on le note. */
const PATIENCE = 24 * HOUR

/** Note une notification : son numéro et ce qu'il faut relire, jamais son contenu. Faux : déjà reçue. */
export async function noteNotification(db: PrismaClient, { id, type, subject }: Notification, now = new Date()): Promise<boolean> {
  return (await db.providerEvent.createMany({ data: [{ id, type, subject, receivedAt: now }], skipDuplicates: true })).count === 1
}

/**
 * Traite une notification notée. Elle dit seulement « regarde » : l'état, le montant, la devise et le mode sont relus chez le
 * prestataire. L'ordre d'arrivée ne compte donc pas, et la traiter deux fois ne change rien.
 */
export async function handleEvent(db: PrismaClient, provider: PaymentProvider, id: string, now = new Date()): Promise<PaymentResult | 'already' | 'later'> {
  const event = await db.providerEvent.findUnique({ where: { id } })
  if (!event || event.doneAt) return 'already'
  const [kind, subject = ''] = event.subject.split(':')
  let isKnown = true, result: PaymentResult = 'done'
  if (kind === 'payment') {
    const state = await provider.readPayment(subject)
    result = state ? await applyPayment(db, state, now) : 'unknown'
    if (result === 'attention') logSecurity('payment_attention', {})
  }
  else if (kind === 'card') {
    const state = await provider.readCard(subject)
    if (state) await applyCard(db, state, now)
  }
  else if (kind === 'refund') isKnown = await handleRefund(db, provider, subject, now)
  else if (kind === 'dispute') {
    const state = await provider.readDispute(subject)
    isKnown = !state || await applyDispute(db, state, now)
  }
  if (!isKnown) {
    if (now.getTime() - event.receivedAt.getTime() < PATIENCE) return 'later'
    logSecurity('payment_event_unknown', { reason: kind })
  }
  // Noté après : si l'enregistrement échoue, l'événement sera repris
  await db.providerEvent.updateMany({ where: { id, doneAt: null }, data: { doneAt: now } })
  return result
}

async function handleRefund(db: PrismaClient, provider: PaymentProvider, id: string, now: Date): Promise<boolean> {
  const refund = await provider.readRefund(id)
  if (!refund) return true
  const { reference, paymentRef } = refund
  const mine = reference && /^[\da-f-]{36}$/.test(reference) ? await db.refund.count({ where: { id: reference, payment: { providerPaymentId: paymentRef } } }) : 0
  if (mine) {
    await applyRefund(db, reference!, refund, now)
    return true
  }
  const payment = paymentRef ? await db.payment.findUnique({ where: { providerPaymentId: paymentRef }, select: { orderId: true, installmentNumber: true, order: { select: { proposalId: true } } } }) : null
  if (!payment) return false
  // Fait directement chez le prestataire : rien n'est deviné ici, un administrateur regarde
  const { orderId, installmentNumber: installment, order: { proposalId } } = payment
  await db.$transaction(async (tx) => {
    await lockSale(tx, { proposalId, orderId })
    const { count } = await tx.order.updateMany({ where: { id: orderId, OR: [{ attention: null }, { attention: { not: 'REFUNDED_OUTSIDE' } }] }, data: { attention: 'REFUNDED_OUTSIDE' } })
    if (!count) return
    await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: 'attention', installment }, now)
    await alertAdmins(tx, now)
  })
  return true
}

/** Reçus mais pas traités : Redis vidé, worker arrêté ou prestataire en panne. */
export const findWaitingEvents = (db: PrismaClient) => db.providerEvent.findMany({ where: { doneAt: null }, orderBy: { receivedAt: 'asc' }, take: 200, select: { id: true } })

/** Retrouve les notifications jamais arrivées. Trois jours en arrière : plus que la durée d'une longue panne ordinaire. */
export async function catchUpEvents(db: PrismaClient, provider: PaymentProvider, now = new Date()): Promise<number> {
  let found = 0
  for (const event of await provider.listNotifications(new Date(now.getTime() - 72 * HOUR))) if (await noteNotification(db, event, now)) found++
  if (found) logSecurity('payment_event_missed', { count: found })
  return found
}
