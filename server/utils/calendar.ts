import type { PrismaClient } from '../../prisma/generated/client'
import type { CalendarSettings, WeeklyHours } from '../../shared/utils/calls'
import { listConflicts } from './calls'
import { recordEvent } from './journal'

const DAY = 24 * 60 * 60_000
/** Assez pour des années de congés, trop peu pour remplir la base. */
export const MAX_EXCEPTIONS = 200
const DEFAULTS = { meetingUrl: null, minNoticeHours: 24, openDays: 30, breakMinutes: 10, maxPerDay: 4 }

/** Agenda d'une doula. Sans agenda encore créé : les réglages de départ, et aucune heure. */
export async function readCalendar(db: PrismaClient, doulaId: string, now = new Date()) {
  const { timezone, calendar } = await db.user.findUniqueOrThrow({
    where: { id: doulaId },
    select: {
      timezone: true,
      calendar: {
        select: {
          readyAt: true, meetingUrl: true, minNoticeHours: true, openDays: true, breakMinutes: true, maxPerDay: true,
          hours: { orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }], select: { weekday: true, startMinute: true, endMinute: true, purpose: true } },
          exceptions: { where: { lastDay: { gte: new Date(now.getTime() - DAY) } }, orderBy: [{ firstDay: 'asc' }, { startMinute: 'asc' }], select: { id: true, kind: true, purpose: true, firstDay: true, lastDay: true, startMinute: true, endMinute: true } },
        },
      },
    },
  })
  const { hours = [], exceptions = [], readyAt = null, ...settings } = calendar ?? DEFAULTS as typeof DEFAULTS & { hours?: never[], exceptions?: never[], readyAt?: null }
  const toDay = (date: Date) => date.toISOString().slice(0, 10)
  return {
    timezone, settings, hours, ready: readyAt !== null,
    exceptions: exceptions.map(e => ({ ...e, firstDay: toDay(e.firstDay), lastDay: toDay(e.lastDay) })),
    /** Appels déjà pris hors des horaires. Jamais annulés tout seuls. */
    conflicts: calendar ? (await listConflicts(db, doulaId, now)).length : 0,
  }
}

const ensureCalendar = (doulaId: string) => ({ where: { doulaId }, create: { doulaId }, update: {} })

export async function saveHours(db: PrismaClient, doulaId: string, hours: WeeklyHours[]): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.doulaCalendar.upsert(ensureCalendar(doulaId))
    // Deux enregistrements en même temps : le second attend, sinon les deux listes s'ajouteraient
    await tx.$queryRaw`SELECT 1 FROM doula_calendars WHERE doula_id = ${doulaId}::uuid FOR UPDATE`
    await tx.availabilityHours.deleteMany({ where: { doulaId } })
    await tx.availabilityHours.createMany({ data: hours.map(range => ({ ...range, doulaId })) })
  })
}

export async function saveSettings(db: PrismaClient, doulaId: string, settings: CalendarSettings): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await tx.doulaCalendar.findUnique({ where: { doulaId }, select: { meetingUrl: true } })
    await tx.doulaCalendar.upsert({ where: { doulaId }, create: { doulaId, ...settings }, update: settings })
    if ((before?.meetingUrl ?? null) !== settings.meetingUrl) await recordEvent(tx, { actorId: doulaId, action: 'doula_link_changed', targetId: doulaId })
  })
}

interface NewException { kind: 'BLOCKED' | 'OPEN', firstDay: string, lastDay: string, startMinute: number, endMinute: number, purpose: 'BOTH' | 'CALLS' | 'APPOINTMENTS' }

/** Renvoie false si la liste est pleine. */
export function addException(db: PrismaClient, doulaId: string, { firstDay, lastDay, ...data }: NewException): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await tx.doulaCalendar.upsert(ensureCalendar(doulaId))
    await tx.$queryRaw`SELECT 1 FROM doula_calendars WHERE doula_id = ${doulaId}::uuid FOR UPDATE`
    if (await tx.availabilityException.count({ where: { doulaId, lastDay: { gte: new Date(Date.now() - DAY) } } }) >= MAX_EXCEPTIONS) return false
    await tx.availabilityException.create({ data: { ...data, doulaId, firstDay: new Date(`${firstDay}T00:00:00Z`), lastDay: new Date(`${lastDay}T00:00:00Z`) } })
    return true
  })
}

export async function removeException(db: PrismaClient, doulaId: string, id: string): Promise<boolean> {
  return (await db.availabilityException.deleteMany({ where: { id, doulaId } })).count === 1
}
