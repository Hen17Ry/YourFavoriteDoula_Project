import type { Prisma, SaleActor } from '../../prisma/generated/client'

/** Opérations gardées dans le journal des ventes. Leur texte est dans i18n/pages/equipe.fr.json, « admin.sales.events ». */
export const SALE_ACTIONS = [
  'proposal_sent', 'proposal_resent', 'proposal_renewed', 'proposal_cancelled', 'payment_started', 'payment_received', 'payment_failed', 'payment_expired',
  'access_opened', 'access_suspended', 'access_resumed', 'access_ended', 'refund_requested', 'refund_done', 'refund_failed',
  'installments_stopped', 'attention', 'settled', 'doula_changed',
  'card_changed', 'dispute_opened', 'dispute_reviewed', 'dispute_won', 'dispute_lost', 'dispute_closed',
] as const
export type SaleAction = typeof SALE_ACTIONS[number]

interface Event {
  proposalId?: string | null
  orderId?: string | null
  actor: SaleActor
  /** Un administrateur ou une doula. Pour la mère : jamais. */
  actorId?: string
  action: SaleAction
  amountCents?: number
  installment?: number
}

/** À appeler dans la transaction de l'opération. La base refuse ensuite de modifier ou d'effacer la ligne. */
export async function recordSale(tx: Prisma.TransactionClient, event: Event, now: Date): Promise<void> {
  await tx.saleEvent.create({ data: { ...event, at: now } })
}

/** Toujours la proposition, puis la commande : deux opérations sur la même vente passent l'une après l'autre, sans se bloquer. */
export async function lockSale(tx: Prisma.TransactionClient, { proposalId, orderId }: { proposalId?: string | null, orderId?: string | null }): Promise<void> {
  if (proposalId) await tx.$queryRaw`SELECT 1 FROM proposals WHERE id = ${proposalId}::uuid FOR UPDATE`
  if (orderId) await tx.$queryRaw`SELECT 1 FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`
}
