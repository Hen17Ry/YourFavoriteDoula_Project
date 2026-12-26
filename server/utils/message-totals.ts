import type { PrismaClient } from '../../prisma/generated/client'
import { currentCare } from './care'

/** Pour l'administrateur : combien de messages attendent, et depuis quand. Ni qui, ni quoi : aucun texte n'est ouvert ici. */
export async function readMessageTotals(db: PrismaClient, now = new Date()): Promise<{ waiting: number, since: Date | null }> {
  const [row] = await db.$queryRaw<{ waiting: number, since: Date | null }[]>`
    SELECT count(*)::int AS waiting, min(m.created_at) AS since
    FROM (${currentCare(now)}) c JOIN messages m ON m.mother_id = c.mother_id AND m.doula_id = c.doula_id AND m.sender_id = c.mother_id
    LEFT JOIN conversations v ON v.mother_id = c.mother_id AND v.doula_id = c.doula_id
    WHERE m.read_at IS NULL OR m.created_at > GREATEST(v.settled_at, '-infinity'::timestamptz,
      (SELECT max(r.created_at) FROM messages r WHERE r.mother_id = c.mother_id AND r.doula_id = c.doula_id AND r.sender_id = c.doula_id))`
  return row!
}
