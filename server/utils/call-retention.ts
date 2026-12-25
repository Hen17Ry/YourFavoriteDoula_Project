import contents from '../../i18n/contenus/fr.json' with { type: 'json' }
import { Prisma } from '../../prisma/generated/client'
import type { PrismaClient } from '../../prisma/generated/client'
import { getContentStatus } from '../../shared/utils/content'
import type { ContentEntry } from '../../shared/utils/content'
import { logSecurity } from './security-log'

const DAY = 24 * 60 * 60_000
const BATCH = 100

/** Entre 30 jours et 10 ans, en jours entiers. Toute autre valeur est invalide : une faute de frappe ne doit rien effacer. */
export const getRetentionDays = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 30 && value <= 3650 ? value : null

/**
 * Durée écrite dans i18n/contenus/fr.json. Elle sert tant que l'administrateur n'en a pas choisi une autre : voir
 * getActiveRetention() dans settings.ts. Null, donc rien n'est effacé, tant qu'un juriste ne l'a pas validée.
 */
export const getApprovedRetention = (entry: ContentEntry = contents.callRetentionDays, now = new Date()): number | null =>
  getContentStatus(entry, now) === 'ready' ? getRetentionDays(entry.value) : null

/**
 * Appels terminés ou annulés, plus vieux que la durée, dont l'adresse n'appartient à aucun compte. Une commande
 * n'existe jamais sans compte : la supprimer efface aussi les appels. Les comptes couvrent donc les commandes.
 */
const isOld = (limit: Date) => Prisma.sql`
  c.ends_at < ${limit} AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = c.user_id OR lower(u.email) = c.email)`
const getLimit = (days: number, now: Date) => new Date(now.getTime() - days * DAY)

/** Simulation : combien d'appels seraient effacés. Ne change rien. */
export async function countOldCalls(db: PrismaClient, days: unknown, now = new Date()): Promise<number> {
  const valid = getRetentionDays(days)
  if (!valid) return 0
  const [row] = await db.$queryRaw<{ count: bigint }[]>`SELECT count(*) AS count FROM discovery_calls c WHERE ${isOld(getLimit(valid, now))}`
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
        SELECT c.id FROM discovery_calls c WHERE ${isOld(getLimit(valid, now))} ORDER BY c.ends_at LIMIT ${batch} FOR UPDATE SKIP LOCKED)`
    total += count
    if (count < batch) break
  }
  if (total) logSecurity('calls_purged', { count: total })
  return total
}
