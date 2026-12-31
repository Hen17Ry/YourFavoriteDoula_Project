import type { CohortStatus, Prisma, PrismaClient } from '../../prisma/generated/client'
import { SESSION_COUNT } from '../../shared/utils/admin'
import { planAccountNotices } from './account-notices'
import { handOverAppointments } from './appointments'
import { lockAgendas, takenOnOverlap } from './calls'
import { currentEnrollment, isBookable, listBookableDoulas, tellApart } from './doulas'
import { getChanges, recordEvent } from './journal'
import { countTaken } from './cohort-places'
import { recordSale } from './sale-journal'
import { findBusyRange } from './slots'
import type { TimeRange } from './slots'

export interface CohortData { name: string, offerId: string, doulaId: string, capacity: number, meetingUrl: string | null, status: CohortStatus }
export type CohortResult = { status: 'done', id: string } | { status: 'unknown' | 'offer' | 'doula' | 'capacity' | 'enrolled' | 'past' } | { status: 'taken', session?: number }

const title = (index: number) => `Séance ${index + 1}`
const toSessions = (sessions: TimeRange[], meetingUrl: string | null) => sessions.map((session, index) => ({ ...session, position: index + 1, title: title(index), meetingUrl }))

/** Crée le groupe et ses séances en une fois. Ces heures disparaissent aussitôt des créneaux de sa doula. */
export async function createCohort(db: PrismaClient, actorId: string, { meetingUrl, ...data }: CohortData, sessions: TimeRange[], now = new Date()): Promise<CohortResult> {
  if (sessions.length !== SESSION_COUNT || sessions[0]!.startsAt <= now) return { status: 'past' }
  return takenOnOverlap<CohortResult>(db.$transaction(async (tx) => {
    await lockAgendas(tx, data.doulaId)
    if (!await tx.offer.count({ where: { id: data.offerId, type: 'GROUP' } })) return { status: 'offer' as const }
    if (!await isBookable(tx, data.doulaId)) return { status: 'doula' as const }
    const session = await findBusyRange(tx, data.doulaId, sessions)
    if (session !== -1) return { status: 'taken' as const, session }
    const { id } = await tx.cohort.create({ data: { ...data, startsAt: sessions[0]!.startsAt, endsAt: sessions.at(-1)!.endsAt, sessions: { create: toSessions(sessions, meetingUrl) } } })
    await recordEvent(tx, { actorId, action: 'cohort_created', targetId: id, details: { doulaId: data.doulaId, startsAt: sessions[0]!.startsAt.toISOString() } })
    return { status: 'done' as const, id }
  }))
}

/**
 * Confie un groupe à une autre doula, avec ses clientes et leurs rendez-vous à venir. Les séances à venir prennent
 * le lien visio de la nouvelle doula. Les deux agendas sont déjà verrouillés ; la base refuse un conflit.
 */
export async function handOverCohort(tx: Prisma.TransactionClient, actorId: string, cohortId: string, doulaId: string, now: Date): Promise<void> {
  const { meetingUrl } = await tx.doulaCalendar.findUniqueOrThrow({ where: { doulaId }, select: { meetingUrl: true } })
  const { doulaId: previous } = await tx.cohort.findUniqueOrThrow({ where: { id: cohortId }, select: { doulaId: true } })
  // Les inscriptions suivent toutes seules : « ON UPDATE CASCADE » dans la base
  await tx.cohort.update({ where: { id: cohortId }, data: { doulaId } })
  await tx.cohortSession.updateMany({ where: { cohortId, endsAt: { gt: now } }, data: { meetingUrl } })
  await handOverAppointments(tx, { cohortId }, doulaId, now)
  const clients = await tx.enrollment.findMany({ where: { cohortId, ...currentEnrollment(now) }, select: { userId: true, order: { select: { id: true, proposalId: true } } } })
  await closeShares(tx, clients.map(({ userId }) => userId), now)
  await planAccountNotices(tx, 'DOULA_CHANGED', clients.map(({ userId }) => userId), doulaId, now)
  await planAccountNotices(tx, 'WORK_GIVEN', [doulaId], null, now)
  await planAccountNotices(tx, 'WORK_TAKEN', [previous], null, now)
  for (const { order } of clients) if (order) await recordSale(tx, { proposalId: order.proposalId, orderId: order.id, actor: 'ADMIN', actorId, action: 'doula_changed' }, now)
}

/** Un accord vaut pour une doula, à ce moment-là. Au changement suivant, la mère choisit à nouveau. */
const closeShares = (tx: Prisma.TransactionClient, userIds: string[], now: Date) => tx.messageShare.updateMany({ where: { motherId: { in: userIds }, withdrawnAt: null }, data: { withdrawnAt: now } })

/**
 * Confie une cliente suivie seule à une autre doula. Ses anciens messages ne suivent pas : il faut son accord. `given` : le
 * choix de l'administrateur pour chaque rendez-vous à venir.
 */
export async function handOverClient(tx: Prisma.TransactionClient, actorId: string, enrollmentId: string, doulaId: string, now: Date, given?: Parameters<typeof handOverAppointments>[4]): Promise<'done' | 'changed' | 'taken'> {
  const { doulaId: previous } = await tx.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { doulaId: true } })
  const { userId, order } = await tx.enrollment.update({ where: { id: enrollmentId }, data: { doulaId }, select: { userId: true, order: { select: { id: true, proposalId: true } } } })
  const result = await handOverAppointments(tx, { id: enrollmentId }, doulaId, now, given)
  if (result !== 'done') return result
  await closeShares(tx, [userId], now)
  await planAccountNotices(tx, 'DOULA_CHANGED', [userId], doulaId, now)
  await planAccountNotices(tx, 'WORK_GIVEN', [doulaId], null, now)
  await planAccountNotices(tx, 'WORK_TAKEN', [previous], null, now)
  if (order) await recordSale(tx, { proposalId: order.proposalId, orderId: order.id, actor: 'ADMIN', actorId, action: 'doula_changed' }, now)
  return 'done'
}

/** Modifie un groupe. Les heures des séances ne bougent que si personne n'est inscrit : sinon, une mère manquerait la sienne. */
export async function updateCohort(db: PrismaClient, actorId: string, id: string, { offerId: _, ...data }: CohortData, sessions: TimeRange[] | null, now = new Date()): Promise<CohortResult> {
  const found = await db.cohort.findUnique({ where: { id }, select: { doulaId: true } })
  if (!found) return { status: 'unknown' }
  return takenOnOverlap<CohortResult>(db.$transaction(async (tx) => {
    await lockAgendas(tx, found.doulaId, data.doulaId)
    // Une inscription au même moment attend la fin de cette modification
    await tx.$queryRaw`SELECT 1 FROM cohorts WHERE id = ${id}::uuid FOR UPDATE`
    const before = await tx.cohort.findUnique({ where: { id }, include: { sessions: { orderBy: { startsAt: 'asc' } }, _count: { select: { enrollments: { where: currentEnrollment(now) }, orders: true, proposals: true } } } })
    if (!before || before.doulaId !== found.doulaId) return { status: 'unknown' as const }
    if (before.endsAt <= now) return { status: 'past' as const }
    // Les places gardées pendant un paiement comptent aussi
    if (data.capacity < await countTaken(tx, id, now)) return { status: 'capacity' as const }
    if (sessions && before._count.enrollments + before._count.orders + before._count.proposals) return { status: 'enrolled' as const }
    if (sessions && (sessions.length !== SESSION_COUNT || sessions[0]!.startsAt <= now)) return { status: 'past' as const }

    const { meetingUrl, doulaId, ...rest } = data
    const isMoved = doulaId !== before.doulaId
    if (isMoved && !await isBookable(tx, doulaId)) return { status: 'doula' as const }
    const upcoming = sessions ?? before.sessions.filter(({ startsAt, status }) => startsAt > now && status === 'SCHEDULED')
    if (sessions || isMoved) {
      const session = await findBusyRange(tx, doulaId, upcoming, { cohortId: id })
      if (session !== -1) return { status: 'taken' as const, session: sessions ? session : before.sessions.indexOf(upcoming[session] as typeof before.sessions[number]) }
    }
    if (sessions) {
      await tx.cohortSession.deleteMany({ where: { cohortId: id } })
    }
    if (isMoved) await handOverCohort(tx, actorId, id, doulaId, now)
    await tx.cohort.update({
      where: { id },
      data: { ...rest, ...(sessions ? { startsAt: sessions[0]!.startsAt, endsAt: sessions.at(-1)!.endsAt, sessions: { create: toSessions(sessions, meetingUrl) } } : {}) },
    })
    const oldUrl = before.sessions.at(-1)?.meetingUrl
    // Le lien saisi l'emporte, sauf si la doula change et que le lien de l'ancienne est resté dans le formulaire
    if (!(isMoved && meetingUrl === oldUrl)) await tx.cohortSession.updateMany({ where: { cohortId: id, startsAt: { gt: now } }, data: { meetingUrl } })

    const changes = getChanges({ capacity: before.capacity, status: before.status }, { capacity: rest.capacity, status: rest.status })
    const fields = [...before.name !== rest.name ? ['name' as const] : [], ...oldUrl !== meetingUrl ? ['link' as const] : [], ...sessions ? ['sessions' as const] : []]
    if (changes || fields.length || isMoved) {
      await recordEvent(tx, { actorId, action: 'cohort_updated', targetId: id, details: { ...(changes ? { changes } : {}), ...(fields.length ? { fields } : {}), ...(isMoved ? { doulaId } : {}) } })
    }
    return { status: 'done' as const, id }
  }))
}

/** Supprime un groupe créé par erreur, et rend ses heures. Impossible dès qu'une personne y est liée. */
export function deleteCohort(db: PrismaClient, actorId: string, id: string): Promise<'done' | 'unknown' | 'enrolled'> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM cohorts WHERE id = ${id}::uuid FOR UPDATE`
    const cohort = await tx.cohort.findUnique({ where: { id }, select: { startsAt: true, doulaId: true, _count: { select: { enrollments: true, orders: true, proposals: true } } } })
    if (!cohort) return 'unknown'
    if (cohort._count.enrollments + cohort._count.orders + cohort._count.proposals) return 'enrolled'
    await tx.cohort.delete({ where: { id } })
    await recordEvent(tx, { actorId, action: 'cohort_deleted', targetId: id, details: { startsAt: cohort.startsAt.toISOString(), doulaId: cohort.doulaId } })
    return 'done'
  })
}

/** Les groupes, vus par l'administrateur : des nombres, jamais les prénoms des mères. */
export async function listCohorts(db: PrismaClient, now = new Date()) {
  const cohorts = await db.cohort.findMany({
    orderBy: [{ endsAt: 'desc' }, { id: 'asc' }], take: 100,
    select: {
      id: true, name: true, capacity: true, status: true, startsAt: true, endsAt: true, offerId: true,
      doula: { select: { id: true, firstName: true, staffStatus: true } },
      sessions: { orderBy: { startsAt: 'asc' }, select: { id: true, position: true, status: true, startsAt: true, endsAt: true, meetingUrl: true } },
      _count: { select: { enrollments: { where: { status: { not: 'ENDED' } } }, orders: true, proposals: true } },
    },
  })
  return {
    cohorts: cohorts.map(({ _count, ...cohort }) => ({ ...cohort, enrolled: _count.enrollments, isLinked: _count.enrollments + _count.orders + _count.proposals > 0, isOver: cohort.endsAt <= now })),
    doulas: await tellApart(db, await listBookableDoulas(db)),
    offers: await db.offer.findMany({ where: { type: 'GROUP' }, orderBy: { createdAt: 'asc' }, select: { id: true, translations: { where: { locale: 'FR' }, select: { name: true } } } })
      .then(offers => offers.map(({ id, translations }) => ({ id, name: translations[0]?.name ?? '' }))),
  }
}
