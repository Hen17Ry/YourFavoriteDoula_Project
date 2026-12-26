import { Prisma } from '../../prisma/generated/client'
import type { PrismaClient } from '../../prisma/generated/client'
import { getRetentionDays } from './call-retention'
import { logSecurity } from './security-log'

const DAY = 24 * 60 * 60_000
const BATCH = 500
/** Plus vieux que la durée, chez une mère dont l'accompagnement est terminé. Pendant l'accompagnement, rien ne disparaît. */
const isOld = (days: number, now: Date) => Prisma.sql`
  m.created_at < ${new Date(now.getTime() - days * DAY)} AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id = m.mother_id AND e.status <> 'ENDED' AND e.ends_at > ${now})`

/** Combien seraient effacés. Ne change rien. */
export async function countOldMessages(db: PrismaClient | Prisma.TransactionClient, days: unknown, now = new Date()): Promise<number> {
  const valid = getRetentionDays(days)
  if (!valid) return 0
  const [row] = await db.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM messages m WHERE ${isOld(valid, now)}`
  return row!.count
}

/** Efface par petits lots. `days` null : rien n'est effacé. Le journal ne garde que le nombre. */
export async function purgeMessages(db: PrismaClient, days: unknown, now = new Date(), batch = BATCH): Promise<number> {
  const valid = getRetentionDays(days)
  if (!valid) return 0
  let total = 0
  for (;;) {
    const count = await db.$executeRaw`DELETE FROM messages WHERE id IN (SELECT m.id FROM messages m WHERE ${isOld(valid, now)} ORDER BY m.created_at LIMIT ${batch} FOR UPDATE SKIP LOCKED)`
    total += count
    if (count < batch) break
  }
  if (total) logSecurity('messages_purged', { count: total })
  return total
}
