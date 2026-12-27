import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient, ReviewDomain } from '../../prisma/generated/client'
import { planAccountNotices } from './account-notices'
import { dropApprovals, isNew } from './contents/review'
import type { Invitation } from './doulas'
import { writeInvitation } from './doulas'
import { recordEvent } from './journal'
import { cancelAllLogins } from './login-requests'
import { closeAllSessions } from './sessions'

/** Prévient tous les administrateurs, celui qui invite compris : si ce n'était pas lui, il l'apprend. */
async function warnAdmins(tx: Prisma.TransactionClient, now: Date): Promise<void> {
  const admins = await tx.user.findMany({ where: { role: 'ADMIN', staffStatus: 'ACTIVE' }, select: { id: true } })
  await planAccountNotices(tx, 'REVIEWER_ADDED', admins.map(({ id }) => id), null, now)
}

/** Invite un relecteur, pour la santé ou le droit. Même règle que pour une doula : une adresse connue garde son seul rôle. */
export async function inviteReviewer(db: PrismaClient, { actorId, firstName, email, domain, country, timezone }: { actorId: string, firstName: string, email: string, domain: Exclude<ReviewDomain, 'TEAM'>, country: string, timezone: string }, now = new Date()): Promise<Invitation> {
  try {
    return await db.$transaction(async (tx) => {
      const known = await tx.user.findUnique({ where: { email }, select: { id: true, role: true, staffStatus: true } })
      if (known && (known.role !== 'REVIEWER' || known.staffStatus === 'ACTIVE')) return { status: 'known' as const }
      const select = { id: true, email: true, firstName: true }
      const reviewer = known
        ? await tx.user.update({ where: { id: known.id }, data: { staffStatus: 'INVITED', firstName }, select })
        : await tx.user.create({ data: { email, firstName, role: 'REVIEWER', staffStatus: 'INVITED', country, timezone }, select })
      // De retour, ou nouveau : ses approbations attendent un jour
      await tx.reviewer.upsert({ where: { userId: reviewer.id }, create: { userId: reviewer.id, domains: [domain] }, update: { domains: [domain], joinedAt: null } })
      const token = await writeInvitation(tx, reviewer.id, now)
      await recordEvent(tx, { actorId, action: 'reviewer_invited', targetId: reviewer.id })
      await warnAdmins(tx, now)
      return { status: 'invited' as const, doula: reviewer, token }
    })
  }
  catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'P2002') return { status: 'known' }
    throw error
  }
}

export async function listReviewers(db: PrismaClient, now = new Date()) {
  const rows = await db.user.findMany({
    where: { role: 'REVIEWER' }, orderBy: [{ staffStatus: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    select: { id: true, firstName: true, email: true, staffStatus: true, twoFactor: { select: { userId: true } }, invitation: { select: { expiresAt: true } }, reviewer: true },
  })
  return rows.map(({ staffStatus, twoFactor, invitation, reviewer, ...row }) => ({
    ...row, status: staffStatus!, domain: reviewer!.domains[0]!, publicName: reviewer!.publicName, title: reviewer!.title, showsName: reviewer!.showNameAt !== null,
    hasTwoFactor: Boolean(twoFactor), isNew: staffStatus === 'ACTIVE' && isNew(reviewer!.joinedAt, now), isExpired: staffStatus === 'INVITED' && !(invitation && invitation.expiresAt > now),
  }))
}

/** Coupe l'accès. Ses approbations passées restent : elles disent ce qui a été vrai. */
export async function disableReviewer(db: PrismaClient, redis: Redis, actorId: string, id: string, now = new Date()): Promise<boolean> {
  const email = await db.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id, role: 'REVIEWER', staffStatus: { not: 'DISABLED' } }, select: { email: true } })
    if (!user) return null
    await tx.doulaInvitation.deleteMany({ where: { doulaId: id } })
    await tx.user.update({ where: { id }, data: { staffStatus: 'DISABLED' } })
    await dropApprovals(tx, id, now)
    await recordEvent(tx, { actorId, action: 'reviewer_disabled', targetId: id })
    return user.email
  })
  if (!email) return false
  await closeAllSessions(redis, id)
  await cancelAllLogins(redis, email)
  return true
}
