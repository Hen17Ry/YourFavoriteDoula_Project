import type { AccountNoticeKind, Prisma, PrismaClient } from '../../prisma/generated/client'
import { isRefused, isSurelyNotSent } from './call-notices'
import type { Mail } from './mail'
import { buildDoulaChangedMail, buildSaleAttentionMail, buildWorkGivenMail, buildWorkTakenMail } from './mail-templates'
import { logSecurity } from './security-log'

const STAFF_MAILS = { WORK_GIVEN: buildWorkGivenMail, WORK_TAKEN: buildWorkTakenMail, SALE_ATTENTION: buildSaleAttentionMail }
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const STALE = 5 * MINUTE

/** Écrit les messages dans la même transaction que le changement. Une personne n'en reçoit qu'un, le plus récent. */
export async function planAccountNotices(tx: Prisma.TransactionClient, kind: AccountNoticeKind, userIds: string[], doulaId: string | null, now: Date): Promise<void> {
  const people = [...new Set(userIds)]
  await tx.accountNotice.updateMany({ where: { userId: { in: people }, kind, sentAt: null, cancelledAt: null }, data: { cancelledAt: now } })
  await tx.accountNotice.createMany({ data: people.map(userId => ({ userId, kind, doulaId, expiresAt: new Date(now.getTime() + 3 * DAY) })) })
}

const isWaiting = (now: Date) => ({
  sentAt: null, cancelledAt: null, expiresAt: { gt: now },
  OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - STALE) }, tries: { lt: 2 } }],
}) satisfies Prisma.AccountNoticeWhereInput

export const findDueAccountNotices = (db: PrismaClient, now: Date) => db.accountNotice.findMany({ where: isWaiting(now), orderBy: { createdAt: 'asc' }, take: 500, select: { id: true } })

/** Envoie un message, une seule fois. Même règle que deliverNotice() : dans le doute, il ne repart pas. */
export async function deliverAccountNotice(db: PrismaClient, id: string, send: (mail: Mail) => Promise<void>, siteUrl: string, now = new Date()): Promise<'sent' | 'skipped'> {
  const { count } = await db.accountNotice.updateMany({ where: { id, ...isWaiting(now) }, data: { claimedAt: now, tries: { increment: 1 } } })
  if (!count) return 'skipped'
  const { kind, user, doula } = await db.accountNotice.findUniqueOrThrow({
    where: { id },
    select: { kind: true, user: { select: { id: true, email: true, firstName: true, staffStatus: true } }, doula: { select: { firstName: true } } },
  })
  if (user.staffStatus === 'DISABLED') {
    await db.accountNotice.update({ where: { id }, data: { cancelledAt: now } })
    return 'skipped'
  }
  try {
    await send(kind !== 'DOULA_CHANGED' ? STAFF_MAILS[kind]({ to: user.email, firstName: user.firstName, siteUrl }) : buildDoulaChangedMail({ to: user.email, firstName: user.firstName, doula: doula!.firstName }))
  }
  catch (error) {
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('email_failed', { userId: user.id, reason: again ? 'account_notice' : 'account_notice uncertain' })
    if (isRefused(error)) await db.accountNotice.update({ where: { id }, data: { cancelledAt: now } })
    if (!again) return 'skipped'
    await db.accountNotice.updateMany({ where: { id, claimedAt: now }, data: { claimedAt: null, tries: { decrement: 1 } } })
    // Sans la cause : elle peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await db.accountNotice.updateMany({ where: { id }, data: { sentAt: new Date() } })
  return 'sent'
}
