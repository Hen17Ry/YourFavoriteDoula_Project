import type { PrismaClient } from '../../../prisma/generated/client'
import { planAccountNotices } from '../account-notices'
import { REVIEW_AGE } from './review'

const MONTH = 30 * 24 * 60 * 60_000
/** Contenus de santé en ligne dont la dernière relecture a plus d'un an. */
export async function findOldReviews(db: PrismaClient, now: Date): Promise<string[]> {
  const rows = await db.content.findMany({
    where: { domain: 'HEALTH', kind: { not: 'FIXED' }, published: { is: { reviews: { none: { decision: 'APPROVED', at: { gt: new Date(now.getTime() - REVIEW_AGE) } } } } } },
    select: { id: true },
  })
  return rows.map(({ id }) => id)
}

/** Un e-mail par mois au plus, tant qu'il reste une relecture ancienne. Le détail est dans l'espace de chacun. */
export async function remindOldReviews(db: PrismaClient, now = new Date()): Promise<void> {
  if (!(await findOldReviews(db, now)).length) return
  const people = await db.user.findMany({
    where: { staffStatus: 'ACTIVE', OR: [{ role: 'ADMIN' }, { role: 'REVIEWER', reviewer: { is: { domains: { has: 'HEALTH' } } } }], accountNotices: { none: { kind: 'REVIEW_OLD', sendAt: { gt: new Date(now.getTime() - MONTH) } } } },
    select: { id: true },
  })
  if (people.length) await db.$transaction(tx => planAccountNotices(tx, 'REVIEW_OLD', people.map(({ id }) => id), null, now))
}
