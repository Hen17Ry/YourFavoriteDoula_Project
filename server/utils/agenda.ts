import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { canChange, isJoinable } from '../../shared/utils/agenda'
import { countAbsences, findBookingAccess, getAppointmentBalance, getBookingState, readAbsenceLimit } from './appointments'
import { findCare } from './care'
import { currentCohort, currentEnrollment } from './doulas'
import { isPaused } from './pause'

const DAY = 24 * 60 * 60_000

/** Le sujet d'une séance est le module du même numéro. */
async function readThemes(db: PrismaClient) {
  const rows = await db.module.findMany({ select: { position: true, translations: { where: { locale: 'FR' }, select: { title: true } } } })
  return new Map(rows.map(({ position, translations }) => [position, translations[0]?.title ?? null]))
}

/**
 * Séances et rendez-vous d'une mère, à elle seule. Le lien visio n'est dans la réponse que de quinze minutes avant jusqu'à la
 * fin : le navigateur ne le reçoit jamais plus tôt. Rien sur les autres participantes, pas même leur nombre.
 */
export async function readMotherAgenda(db: PrismaClient, motherId: string, now = new Date()) {
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: motherId }, select: { timezone: true } })
  const groups = await db.enrollment.findMany({
    where: { userId: motherId, cohortId: { not: null }, ...currentEnrollment(now) },
    select: { status: true, doula: { select: { firstName: true } }, cohort: { select: { sessions: { select: { id: true, position: true, startsAt: true, endsAt: true, status: true, moves: true, meetingUrl: true } } } } },
  })
  // Pendant une pause, les séances et leurs thèmes ne s'affichent plus. Sa place, elle, est gardée.
  const themes = await readThemes(db), paused = await isPaused(db, motherId)
  const sessions = (paused ? [] : groups).flatMap(({ status, doula, cohort }) => cohort!.sessions.map(({ meetingUrl, ...session }) => ({
    ...session, theme: themes.get(session.position) ?? null, doula: doula.firstName, isSuspended: status !== 'ACTIVE',
    joinUrl: status === 'ACTIVE' && session.status === 'SCHEDULED' && isJoinable(session, now.getTime()) ? meetingUrl : null,
  }))).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())

  const access = await findBookingAccess(db, motherId, now)
  const rows = await db.appointment.findMany({
    where: { enrollment: { userId: motherId, ...currentEnrollment(now) } }, orderBy: { startsAt: 'asc' },
    select: { id: true, startsAt: true, endsAt: true, status: true, moves: true, enrollment: { select: { doula: { select: { firstName: true, staffStatus: true, calendar: { select: { meetingUrl: true } } } } } } },
  })
  return {
    now, timezone, sessions,
    hasCare: await findCare(db, motherId, now) !== null,
    booking: access && {
      state: await getBookingState(db, access), limit: await readAbsenceLimit(db), ...await getAppointmentBalance(db, access.id), included: access.includedAppointments, endsAt: access.endsAt,
      doula: (await db.user.findUniqueOrThrow({ where: { id: access.doulaId }, select: { firstName: true } })).firstName,
    },
    appointments: rows.map(({ enrollment: { doula }, ...row }) => ({
      ...row, doula: doula.firstName, canChange: row.status === 'SCHEDULED' && canChange(row.startsAt, now.getTime()),
      joinUrl: row.status === 'SCHEDULED' && doula.staffStatus === 'ACTIVE' && isJoinable(row, now.getTime()) ? doula.calendar?.meetingUrl ?? null : null,
    })),
  }
}
export type MotherAgenda = Awaited<ReturnType<typeof readMotherAgenda>>

/** Son prochain moment avec sa doula : séance de groupe ou rendez-vous. */
export function findNext({ sessions, appointments, now }: MotherAgenda) {
  return [
    ...sessions.filter(({ isSuspended }) => !isSuspended).map(({ theme, ...row }) => ({ ...row, kind: 'session' as const, theme })),
    ...appointments.map(row => ({ ...row, kind: 'appointment' as const, theme: null })),
  ].filter(({ status, endsAt }) => status === 'SCHEDULED' && endsAt > now).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map(({ kind, id, startsAt, endsAt, theme, doula, joinUrl, moves }) => ({ moves, kind, id, startsAt, endsAt, theme, doula, joinUrl }))[0] ?? null
}

const CLIENT = { select: { id: true, user: { select: { firstName: true } } } } as const
const APPOINTMENT = { id: true, startsAt: true, endsAt: true, status: true, enrollment: CLIENT } satisfies Prisma.AppointmentSelect
const flatten = ({ enrollment, ...row }: Prisma.AppointmentGetPayload<{ select: typeof APPOINTMENT }>) => ({ ...row, client: { id: enrollment.id, firstName: enrollment.user.firstName } })

/** L'agenda d'une doula : ses clientes et ses groupes actuels seulement. Une cliente confiée à une autre disparaît aussitôt d'ici. */
export async function readDoulaAgenda(db: PrismaClient, doulaId: string, now = new Date()) {
  const { timezone, calendar } = await db.user.findUniqueOrThrow({ where: { id: doulaId }, select: { timezone: true, calendar: { select: { meetingUrl: true } } } })
  const mine = { doulaId, ...currentEnrollment(now) }
  const rows = (await db.appointment.findMany({ where: { enrollment: mine, endsAt: { gt: new Date(now.getTime() - 90 * DAY) } }, orderBy: { startsAt: 'asc' }, select: APPOINTMENT })).map(flatten)
  const sessions = await db.cohortSession.findMany({
    where: { cohort: { doulaId, ...currentCohort(now) }, endsAt: { gt: now } }, orderBy: { startsAt: 'asc' },
    select: { id: true, position: true, startsAt: true, endsAt: true, status: true, meetingUrl: true, cohort: { select: { id: true, name: true } } },
  })
  const absent = await db.enrollment.findMany({ where: { ...mine, appointments: { some: { status: 'NO_SHOW' } } }, select: { bookingReopenedAt: true, ...CLIENT.select } })
  const blocked = [], limit = await readAbsenceLimit(db)
  for (const row of absent) if (await countAbsences(db, row) >= limit) blocked.push({ id: row.id, firstName: row.user.firstName })
  const themes = await readThemes(db)
  return {
    now, timezone, absenceLimit: limit, meetingUrl: calendar?.meetingUrl ?? null, blocked,
    upcoming: rows.filter(({ status, endsAt }) => status === 'SCHEDULED' && endsAt > now),
    /** Terminés, mais pas encore notés : ils occupent toujours un des rendez-vous achetés. */
    toMark: rows.filter(({ status, endsAt }) => status === 'SCHEDULED' && endsAt <= now),
    past: rows.filter(({ status }) => status !== 'SCHEDULED').reverse().slice(0, 50),
    sessions: sessions.map(session => ({ ...session, theme: themes.get(session.position) ?? null })),
  }
}
