import type { AccountNoticeKind, Prisma, PrismaClient } from '../../prisma/generated/client'
import { buildWaitingMail } from './agenda-mails'
import { findNextDeadline } from './deadlines'
import { isRefused, isSurelyNotSent } from './call-notices'
import type { Mail, SealedMail } from './mail'
import { buildClientPausedMail, buildDisputeMail, buildDoulaChangedMail, buildMailLimitMail, buildReviewMail, buildSaleAttentionMail, buildWorkGivenMail, buildWorkTakenMail } from './mail-templates'
import { maySend, seal } from './may-send'
import { hasUnread } from './message-notices'
import { logSecurity } from './security-log'

const STAFF_MAILS = { WORK_GIVEN: buildWorkGivenMail, WORK_TAKEN: buildWorkTakenMail, SALE_ATTENTION: buildSaleAttentionMail, CLIENT_PAUSED: buildClientPausedMail, MAIL_LIMIT: buildMailLimitMail }
function build(kind: Exclude<AccountNoticeKind, 'SALE_DISPUTED'>, { email: to, firstName, role }: { email: string, firstName: string, role: string }, siteUrl: string): Mail {
  if (kind === 'MESSAGE_WAITING' || kind === 'HELP_ASKED') return buildWaitingMail(kind === 'HELP_ASKED' ? 'help' : 'message', { to, isDoula: role === 'DOULA', siteUrl })
  if (kind === 'REVIEW_ASKED' || kind === 'REVIEW_DONE' || kind === 'REVIEW_OLD' || kind === 'REVIEWER_ADDED') return buildReviewMail(kind, { to, firstName, role, siteUrl })
  return kind === 'DOULA_CHANGED' ? buildDoulaChangedMail({ to, firstName, siteUrl }) : STAFF_MAILS[kind]({ to, firstName, siteUrl })
}
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const STALE = 5 * MINUTE

/** Écrit les messages dans la même transaction que le changement. Une personne n'en reçoit qu'un, le plus récent. */
export async function planAccountNotices(tx: Prisma.TransactionClient, kind: AccountNoticeKind, userIds: string[], doulaId: string | null, now: Date): Promise<void> {
  const people = [...new Set(userIds)]
  await tx.accountNotice.updateMany({ where: { userId: { in: people }, kind, sentAt: null, cancelledAt: null }, data: { cancelledAt: now } })
  await tx.accountNotice.createMany({ data: people.map(userId => ({ userId, kind, doulaId, sendAt: now, expiresAt: new Date(now.getTime() + 3 * DAY) })) })
}

const isWaiting = (now: Date) => ({
  sentAt: null, cancelledAt: null, expiresAt: { gt: now },
  OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - STALE) }, tries: { lt: 2 } }],
}) satisfies Prisma.AccountNoticeWhereInput

export const findDueAccountNotices = (db: PrismaClient, now: Date) => db.accountNotice.findMany({ where: { ...isWaiting(now), sendAt: { lte: now } }, orderBy: { createdAt: 'asc' }, take: 500, select: { id: true } })

/** Envoie un message, une seule fois. Même règle que deliverNotice() : dans le doute, il ne repart pas. */
export async function deliverAccountNotice(db: PrismaClient, id: string, send: (mail: SealedMail) => Promise<void>, siteUrl: string, now = new Date()): Promise<'sent' | 'skipped'> {
  const { count } = await db.accountNotice.updateMany({ where: { id, ...isWaiting(now), sendAt: { lte: now } }, data: { claimedAt: now, tries: { increment: 1 } } })
  if (!count) return 'skipped'
  const { kind, user } = await db.accountNotice.findUniqueOrThrow({
    where: { id },
    select: { kind: true, user: { select: { id: true, email: true, firstName: true, role: true, staffStatus: true, timezone: true } } },
  })
  const isStale = user.staffStatus === 'DISABLED' || (kind === 'MESSAGE_WAITING' && !await hasUnread(db, user.id, now))
  const permit = isStale ? null : await maySend(db, `account:${kind}`, { userId: user.id, email: user.email }, now)
  if (!permit) {
    await db.accountNotice.update({ where: { id }, data: { cancelledAt: now } })
    return 'skipped'
  }
  try {
    const mail = kind === 'SALE_DISPUTED' ? buildDisputeMail({ to: user.email, firstName: user.firstName, timezone: user.timezone, dueAt: await findNextDeadline(db), siteUrl }) : build(kind, user, siteUrl)
    await send(seal(mail, permit, siteUrl, `letter-${id}`))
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
