import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import type { AppointmentChoice } from './appointments'
import type { Candidate, Fit } from './calls'
import { handOverCall, listCallCandidates, lockAgendas, takenOnOverlap } from './calls'
import { planNotices } from './call-notices'
import { handOverClient, handOverCohort } from './cohorts'
import { BOOKABLE, currentCohort, currentEnrollment, listBookableDoulas, tellApart } from './doulas'
import { recordEvent } from './journal'
import { cancelAllLogins } from './login-requests'
import { closeAllSessions } from './sessions'
import { findBusyRange } from './slots'
import type { TimeRange } from './slots'

type Tx = Prisma.TransactionClient

const readCalls = (tx: Tx, doulaId: string, now: Date) => tx.discoveryCall.findMany({ where: { doulaId, status: 'BOOKED', startsAt: { gt: now } }, orderBy: { startsAt: 'asc' } })
const appointments = (now: Date) => ({ where: { status: 'SCHEDULED', startsAt: { gt: now } }, select: { startsAt: true, endsAt: true } }) satisfies Prisma.Enrollment$appointmentsArgs
const readCohorts = (tx: Tx, doulaId: string, now: Date) => tx.cohort.findMany({
  where: { doulaId, ...currentCohort(now) }, orderBy: { startsAt: 'asc' },
  select: { id: true, name: true, sessions: { where: { startsAt: { gt: now }, status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, select: { startsAt: true, endsAt: true } }, enrollments: { where: currentEnrollment(now), select: { appointments: appointments(now) } } },
})
/** Clientes suivies seules. Celles d'un groupe suivent leur groupe. */
const readClients = (tx: Tx, doulaId: string, now: Date) => tx.enrollment.findMany({
  where: { doulaId, cohortId: null, ...currentEnrollment(now) }, orderBy: { startsAt: 'asc' },
  select: { id: true, user: { select: { firstName: true } }, offer: { select: { translations: { where: { locale: 'FR' }, select: { name: true } } } }, appointments: appointments(now) },
})

/** `sessions` : une séance de groupe en conflit écarte cette doula. `booked` : un rendez-vous en conflit serait annulé, leur nombre est affiché. */
export type Heir = Candidate & { clashes: number }
async function rate(tx: Tx, doulas: { id: string, firstName: string }[], sessions: TimeRange[], booked: TimeRange[]): Promise<Heir[]> {
  const rated: Heir[] = []
  for (const doula of doulas) {
    let clashes = 0
    for (const range of booked) if (await findBusyRange(tx, doula.id, [range]) !== -1) clashes++
    rated.push({ ...doula, clashes, fit: await findBusyRange(tx, doula.id, sessions) === -1 ? 'free' as Fit : 'busy' as Fit })
  }
  return rated.sort((a, b) => Number(a.fit === 'busy') - Number(b.fit === 'busy') || a.clashes - b.clashes)
}

/** Tout ce que cette doula laisse, et qui pourrait le reprendre. Une doula occupée à la même heure n'est pas proposée. */
export async function readDeparture(db: PrismaClient, doulaId: string, now = new Date()) {
  const doula = await db.user.findFirst({ where: { id: doulaId, role: 'DOULA', staffStatus: 'ACTIVE' }, select: { id: true, firstName: true } })
  if (!doula) return null
  const others = await tellApart(db, (await listBookableDoulas(db)).filter(({ id }) => id !== doulaId))
  const calls = []
  for (const call of await readCalls(db, doulaId, now)) calls.push({ id: call.id, startsAt: call.startsAt, firstName: call.firstName, options: await listCallCandidates(db, call, now) })
  const cohorts = []
  for (const { id, name, sessions, enrollments } of await readCohorts(db, doulaId, now)) {
    cohorts.push({ id, name, next: sessions[0]?.startsAt ?? null, enrolled: enrollments.length, options: await rate(db, others, sessions, enrollments.flatMap(item => item.appointments)) })
  }
  const clients = []
  for (const { id, user, offer, appointments: booked } of await readClients(db, doulaId, now)) {
    clients.push({ id, firstName: user.firstName, offer: offer.translations[0]?.name ?? '', appointments: booked.length, options: await rate(db, others, [], booked) })
  }
  return { doula, calls, cohorts, clients }
}

/** `to` : la doula qui reprend. Null : l'appel est annulé ; pour un groupe ou une cliente, à décider plus tard. */
export interface Choice { id: string, to: string | null }
export interface Departure { calls: Choice[], cohorts: Choice[], clients: Choice[] }

const sameIds = (choices: Choice[], rows: { id: string }[]) => choices.length === rows.length && new Set(choices.map(({ id }) => id)).size === rows.length && rows.every(({ id }) => choices.some(choice => choice.id === id))

/**
 * Coupe l'accès d'une doula et confie ce qu'elle laisse, en une seule fois : tout passe, ou rien ne change.
 * `changed` : quelque chose est arrivé depuis l'affichage de la liste. `taken` : une doula choisie n'est plus libre.
 */
export async function disableDoula(db: PrismaClient, redis: Redis, actorId: string, doulaId: string, { calls, cohorts, clients }: Departure, now = new Date()): Promise<'done' | 'unknown' | 'changed' | 'taken'> {
  const targets = [...new Set([...calls, ...cohorts, ...clients].flatMap(({ to }) => to ?? []))]
  if (targets.includes(doulaId)) return 'taken'
  const result = await takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgendas(tx, doulaId, ...targets)
    const { count } = await tx.user.updateMany({ where: { id: doulaId, role: 'DOULA', staffStatus: 'ACTIVE' }, data: { staffStatus: 'DISABLED' } })
    if (!count) return 'unknown' as const
    const rows = { calls: await readCalls(tx, doulaId, now), cohorts: await readCohorts(tx, doulaId, now), clients: await readClients(tx, doulaId, now) }
    if (!sameIds(calls, rows.calls) || !sameIds(cohorts, rows.cohorts) || !sameIds(clients, rows.clients)) return cancel('changed')
    if (await tx.user.count({ where: { ...BOOKABLE, id: { in: targets } } }) !== targets.length) return cancel('taken')

    for (const call of rows.calls) {
      const { to } = calls.find(({ id }) => id === call.id)!
      if (to) await handOverCall(tx, call, { doulaId: to }, now)
      else {
        await tx.discoveryCall.update({ where: { id: call.id }, data: { status: 'CANCELLED' } })
        await planNotices(tx, call, 'CANCELLED', ['GUEST'], now)
      }
    }
    for (const { id, to } of cohorts) if (to) await handOverCohort(tx, actorId, id, to, now)
    for (const { id, to } of clients) if (to) await handOverClient(tx, actorId, id, to, now)
    await recordEvent(tx, { actorId, action: 'doula_disabled', targetId: doulaId, details: {
      calls: calls.filter(({ to }) => to).length, cancelled: calls.filter(({ to }) => !to).length,
      cohorts: cohorts.filter(({ to }) => to).length, clients: clients.filter(({ to }) => to).length,
    } })
    return 'done' as const
  }, { timeout: 30_000 }).catch((error: unknown) => {
    if (error instanceof Stop) return error.reason
    throw error
  }))
  if (typeof result === 'object') return 'taken'
  if (result === 'done') {
    // La base coupe déjà l'accès : readAuth() la relit à chaque requête. Ceci retire en plus les sessions et les liens en attente.
    const { email } = await db.user.findUniqueOrThrow({ where: { id: doulaId }, select: { email: true } })
    await closeAllSessions(redis, doulaId)
    await cancelAllLogins(redis, email)
  }
  return result
}

/** Annule toute la transaction, l'accès coupé compris, et dit pourquoi. */
class Stop extends Error {
  constructor(readonly reason: 'changed' | 'taken') {
    super(reason)
  }
}
function cancel(reason: 'changed' | 'taken'): never {
  throw new Stop(reason)
}

/** Confie une cliente suivie seule, avec un choix pour chacun de ses rendez-vous à venir. Tout passe, ou rien ne change. */
export async function reassignClient(db: PrismaClient, redis: Redis, actorId: string, enrollmentId: string, doulaId: string, choices: AppointmentChoice[], now = new Date()): Promise<'done' | 'unknown' | 'taken' | 'changed'> {
  const found = await db.enrollment.findFirst({ where: { id: enrollmentId, cohortId: null, ...currentEnrollment(now) }, select: { doulaId: true } })
  if (!found) return 'unknown'
  if (found.doulaId === doulaId) return 'taken'
  const result = await takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgendas(tx, found.doulaId, doulaId)
    if (!await tx.enrollment.count({ where: { id: enrollmentId, doulaId: found.doulaId } }) || !await tx.user.count({ where: { ...BOOKABLE, id: doulaId } })) return 'taken' as const
    const moved = await handOverClient(tx, actorId, enrollmentId, doulaId, now, { choices, redis })
    if (moved !== 'done') return cancel(moved)
    await recordEvent(tx, { actorId, action: 'client_reassigned', targetId: found.doulaId, details: { doulaId, clients: 1 } })
    return 'done' as const
  }).catch((error: unknown) => {
    if (error instanceof Stop) return error.reason
    throw error
  }))
  return typeof result === 'object' ? 'taken' : result
}

/** Groupes et clientes en cours dont la doula n'a plus d'accès. */
export async function listOrphans(db: PrismaClient, now = new Date()) {
  const doula = { is: { staffStatus: { not: 'ACTIVE' as const } } }
  const others = await tellApart(db, await listBookableDoulas(db))
  const clients = []
  for (const row of await db.enrollment.findMany({
    where: { cohortId: null, doula, ...currentEnrollment(now) }, orderBy: { startsAt: 'asc' },
    select: { id: true, user: { select: { firstName: true } }, doula: { select: { firstName: true } }, appointments: appointments(now) },
  })) clients.push({ id: row.id, firstName: row.user.firstName, doula: row.doula.firstName, options: await rate(db, others, [], row.appointments) })
  const cohorts = await db.cohort.findMany({
    where: { doula, ...currentCohort(now) }, orderBy: { startsAt: 'asc' },
    select: { id: true, name: true, sessions: { where: { startsAt: { gt: now }, status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true } } },
  })
  return { clients, cohorts: cohorts.map(({ sessions, ...cohort }) => ({ ...cohort, next: sessions[0]?.startsAt ?? null })) }
}
