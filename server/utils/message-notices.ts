import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { findCare } from './care'

const MINUTE = 60_000
/** Le temps d'écrire un second message, ou de le lire directement dans la page. */
const QUIET = 5 * MINUTE
/** Au plus un e-mail par heure, même pour dix messages. */
const GAP = 60 * MINUTE

/** « Un message t'attend » : un seul en attente par personne. Il part après un court silence, et jamais plus d'une fois par heure. */
export async function planMessageNotice(tx: Prisma.TransactionClient, userId: string, now: Date): Promise<void> {
  // Deux messages au même instant : le second voit l'avis du premier
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`message:${userId}`}, 8))`
  const mine = { userId, kind: 'MESSAGE_WAITING' } as const
  if (await tx.accountNotice.count({ where: { ...mine, sentAt: null, cancelledAt: null, claimedAt: null, expiresAt: { gt: now } } })) return
  const last = await tx.accountNotice.findFirst({ where: { ...mine, claimedAt: { not: null } }, orderBy: { claimedAt: 'desc' }, select: { claimedAt: true } })
  const sendAt = new Date(Math.max(now.getTime() + QUIET, (last?.claimedAt?.getTime() ?? 0) + GAP))
  await tx.accountNotice.create({ data: { ...mine, sendAt, expiresAt: new Date(sendAt.getTime() + 24 * GAP) } })
}

/** Relu au moment d'envoyer : tout a peut-être été lu, ou la cliente confiée à une autre. */
export async function hasUnread(db: PrismaClient, userId: string, now: Date): Promise<boolean> {
  const rows = await db.message.findMany({ where: { readAt: null, senderId: { not: userId }, OR: [{ motherId: userId }, { doulaId: userId }] }, distinct: ['motherId', 'doulaId'], select: { motherId: true, doulaId: true } })
  for (const { motherId, doulaId } of rows) if ((await findCare(db, motherId, now))?.doulaId === doulaId) return true
  return false
}
