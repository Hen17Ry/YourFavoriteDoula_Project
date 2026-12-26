import { Prisma } from '../../prisma/generated/client'
import type { PrismaClient } from '../../prisma/generated/client'
import { logSecurity } from './security-log'

const DAY = 24 * 60 * 60_000
const BATCH = 100

/** Entre 30 jours et 10 ans, en jours entiers. Toute autre valeur est invalide : une faute de frappe ne doit rien effacer. */
export const getRetentionDays = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 30 && value <= 3650 ? value : null

/**
 * Appels terminés ou annulés, plus vieux que la durée, dont l'adresse n'appartient à aucun compte ni à aucune
 * vente : une proposition encore valable, un paiement reçu ou une vente à traiter gardent l'appel, donc l'adresse où écrire.
 */
const isOld = (limit: Date, now: Date) => Prisma.sql`
  c.ends_at < ${limit} AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = c.user_id OR lower(u.email) = c.email)
  AND NOT EXISTS (
    SELECT 1 FROM proposals p WHERE p.call_id = c.id AND ((p.status = 'SENT' AND p.expires_at > ${now}) OR EXISTS (
      SELECT 1 FROM orders o LEFT JOIN payments y ON y.order_id = o.id LEFT JOIN payment_attempts a ON a.payment_id = y.id
      WHERE o.proposal_id = p.id AND (o.attention IS NOT NULL OR y.status = 'PAID' OR a.status = 'OPEN'))))`
const getLimit = (days: number, now: Date) => new Date(now.getTime() - days * DAY)

/** Simulation : combien d'appels seraient effacés. Ne change rien. */
export async function countOldCalls(db: PrismaClient | Prisma.TransactionClient, days: unknown, now = new Date()): Promise<number> {
  const valid = getRetentionDays(days)
  if (!valid) return 0
  const [row] = await db.$queryRaw<{ count: bigint }[]>`SELECT count(*) AS count FROM discovery_calls c WHERE ${isOld(getLimit(valid, now), now)}`
  return Number(row!.count)
}

/** Efface par petits lots. Le journal ne garde que le nombre. */
export async function purgeCalls(db: PrismaClient, days: unknown, now = new Date(), batch = BATCH): Promise<number> {
  const valid = getRetentionDays(days)
  if (!valid) return 0
  let total = 0
  for (;;) {
    const count = await db.$executeRaw`
      DELETE FROM discovery_calls WHERE id IN (
        SELECT c.id FROM discovery_calls c WHERE ${isOld(getLimit(valid, now), now)} ORDER BY c.ends_at LIMIT ${batch} FOR UPDATE SKIP LOCKED)`
    total += count
    if (count < batch) break
  }
  if (total) logSecurity('calls_purged', { count: total })
  return total
}
