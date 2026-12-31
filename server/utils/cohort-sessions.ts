import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { fromLocal } from '../../shared/utils/zones'
import { planAgendaNotices } from './agenda-notices'
import { lockAgendas, takenOnOverlap } from './calls'
import { currentEnrollment } from './doulas'
import { getAccessEnd } from './enrollments'
import { recordEvent } from './journal'
import { findBusyRange } from './slots'

/** La doula du groupe, ou un administrateur. */
export interface SessionActor { userId: string, role: 'DOULA' | 'ADMIN' }
export type SessionResult = 'done' | 'unknown' | 'past' | 'taken' | 'date'
/** L'accès des inscrites suit la séance et ne raccourcit jamais : une faute dans l'année ne se rattraperait pas. */
const LATEST = 366 * 24 * 60 * 60_000

const ROW = { include: { cohort: { select: { id: true, doulaId: true, startsAt: true, endsAt: true } } } } satisfies Prisma.CohortSessionDefaultArgs
type Row = Prisma.CohortSessionGetPayload<typeof ROW>

async function withSession(db: PrismaClient, { userId, role }: SessionActor, id: string, work: (tx: Prisma.TransactionClient, row: Row) => Promise<SessionResult>): Promise<SessionResult> {
  // La séance du groupe d'une autre répond comme une séance qui n'existe pas
  const where = { id, ...role === 'DOULA' ? { cohort: { doulaId: userId } } : {} }
  const found = await db.cohortSession.findFirst({ where, ...ROW })
  if (!found) return 'unknown'
  const result = await takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgendas(tx, found.cohort.doulaId)
    // Une inscription au même moment attend la fin de ce changement
    await tx.$queryRaw`SELECT 1 FROM cohorts WHERE id = ${found.cohort.id}::uuid FOR UPDATE`
    const row = await tx.cohortSession.findFirst({ where, ...ROW })
    if (!row) return 'unknown'
    return row.cohort.doulaId === found.cohort.doulaId ? work(tx, row) : 'taken'
  }))
  return typeof result === 'object' ? 'taken' : result
}

/** Toutes les inscrites, suspendues comprises, et la doula, même si le changement vient d'elle : l'e-mail met aussi son calendrier à jour. */
async function tellEveryone(tx: Prisma.TransactionClient, kind: 'MOVED' | 'CANCELLED', { userId }: SessionActor, { id, cohort }: Row, forStart: Date, now: Date): Promise<void> {
  const clients = await tx.enrollment.findMany({ where: { cohortId: cohort.id, ...currentEnrollment(now) }, select: { userId: true } })
  await planAgendaNotices(tx, { kind, sessionId: id, forStart, userIds: [...clients.map(client => client.userId), cohort.doulaId] }, now)
  await recordEvent(tx, { actorId: userId, action: kind === 'MOVED' ? 'session_moved' : 'session_cancelled', targetId: cohort.id, details: { startsAt: forStart.toISOString() } })
}

/**
 * Change la date d'une séance, ou en donne une nouvelle à une séance annulée. Sa durée ne change pas. L'heure est lue dans le
 * fuseau de la personne qui la choisit. L'ancienne date reste en mémoire : un module déjà ouvert ne se referme pas.
 */
export async function moveSession(db: PrismaClient, actor: SessionActor, id: string, { day, minute }: { day: string, minute: number }, now = new Date()): Promise<SessionResult> {
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { timezone: true } })
  const startsAt = new Date(fromLocal(day, minute, timezone))
  return withSession(db, actor, id, async (tx, row) => {
    if (startsAt <= now || (row.status === 'SCHEDULED' && row.startsAt <= now)) return 'past'
    if (startsAt.getTime() > now.getTime() + LATEST) return 'date'
    if (row.status === 'SCHEDULED' && row.startsAt.getTime() === startsAt.getTime()) return 'done'
    const endsAt = new Date(startsAt.getTime() + row.endsAt.getTime() - row.startsAt.getTime())
    if (await findBusyRange(tx, row.cohort.doulaId, [{ startsAt, endsAt }], { sessionId: id }) !== -1) return 'taken'
    await tx.sessionDate.create({ data: { sessionId: id, startsAt: row.startsAt, until: now } })
    await tx.cohortSession.update({ where: { id }, data: { startsAt, endsAt, status: 'SCHEDULED', datedAt: now, moves: { increment: 1 } } })
    await followSessions(tx, row.cohort)
    await tellEveryone(tx, 'MOVED', actor, row, startsAt, now)
    return 'done'
  })
}

export const cancelSession = (db: PrismaClient, actor: SessionActor, id: string, now = new Date()): Promise<SessionResult> =>
  withSession(db, actor, id, async (tx, row) => {
    if (row.status !== 'SCHEDULED' || row.startsAt <= now) return 'past'
    await tx.cohortSession.update({ where: { id }, data: { status: 'CANCELLED', moves: { increment: 1 } } })
    await tellEveryone(tx, 'CANCELLED', actor, row, row.startsAt, now)
    return 'done'
  })

/** Le groupe suit ses séances. S'il finit plus tard, l'accès des inscrites s'allonge d'autant. Il ne raccourcit jamais. */
async function followSessions(tx: Prisma.TransactionClient, cohort: Row['cohort']): Promise<void> {
  const { _min, _max } = await tx.cohortSession.aggregate({ where: { cohortId: cohort.id }, _min: { startsAt: true }, _max: { endsAt: true } })
  const endsAt = _max.endsAt! > cohort.endsAt ? _max.endsAt! : cohort.endsAt
  await tx.cohort.update({ where: { id: cohort.id }, data: { startsAt: _min.startsAt!, endsAt } })
  if (endsAt.getTime() === cohort.endsAt.getTime()) return
  const rows = await tx.enrollment.findMany({ where: { cohortId: cohort.id, status: { not: 'ENDED' } }, select: { id: true, startsAt: true, endsAt: true, offer: { select: { accessMonths: true } }, order: { select: { accessMonths: true } } } })
  for (const row of rows) {
    const end = getAccessEnd({ accessMonths: row.order?.accessMonths ?? row.offer.accessMonths, purchasedAt: row.startsAt, cohortEndsAt: endsAt })
    if (end > row.endsAt) await tx.enrollment.update({ where: { id: row.id }, data: { endsAt: end } })
  }
}
