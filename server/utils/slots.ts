import type { ExceptionKind, Prisma, PrismaClient } from '../../prisma/generated/client'
import { CALL_MINUTES } from '../../shared/utils/calls'
import { addDays, fromLocal, getLocalDay, getWeekday } from '../../shared/utils/zones'

type Db = PrismaClient | Prisma.TransactionClient
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

type Range = [from: number, to: number]
export interface Agenda {
  /** Fuseau de la doula : ses règles sont écrites à cette heure-là. */
  timezone: string
  minNoticeHours: number
  openDays: number
  breakMinutes: number
  maxPerDay: number
  hours: { weekday: number, startMinute: number, endMinute: number }[]
  /** Jours écrits « 2027-03-28 », le dernier compris. */
  exceptions: { kind: ExceptionKind, firstDay: string, lastDay: string, startMinute: number, endMinute: number }[]
  /** Appels, rendez-vous et séances de groupe déjà prévus. */
  busy: { startsAt: Date, endsAt: Date, isCall: boolean }[]
}

/** Plages du jour, en temps réel : un changement d'heure au milieu les raccourcit ou les allonge. */
function getRanges({ timezone, hours, exceptions }: Agenda, day: string, kind: 'OPEN' | 'BLOCKED'): Range[] {
  const listed = exceptions.filter(e => e.kind === kind && e.firstDay <= day && day <= e.lastDay)
  const weekly = kind === 'OPEN' ? hours.filter(h => h.weekday === getWeekday(day)) : []
  const ranges = [...weekly, ...listed]
    .map(({ startMinute, endMinute }): Range => [fromLocal(day, startMinute, timezone), fromLocal(day, endMinute, timezone)])
    .sort((a, b) => a[0] - b[0])
  // Deux plages qui se touchent n'en font qu'une : les créneaux gardent leur régularité
  return ranges.reduce<Range[]>((merged, [from, to]) => {
    const last = merged.at(-1)
    if (last && from <= last[1]) last[1] = Math.max(last[1], to)
    else if (to > from) merged.push([from, to])
    return merged
  }, [])
}

const overlaps = ([from, to]: Range, [start, end]: Range) => from < end && to > start

/** Un appel déjà pris tient-il encore dans les horaires ? Sert à montrer les conflits, jamais à annuler. */
export function isInsideHours(agenda: Agenda, startsAt: Date, endsAt: Date): boolean {
  const call: Range = [startsAt.getTime(), endsAt.getTime()]
  const day = getLocalDay(call[0], agenda.timezone)
  return getRanges(agenda, day, 'OPEN').some(([from, to]) => from <= call[0] && to >= call[1])
    && ![day, addDays(day, 1)].some(d => getRanges(agenda, d, 'BLOCKED').some(range => overlaps(range, call)))
}

/**
 * Seul calcul des créneaux libres, pour l'affichage comme pour la réservation, et plus tard pour les
 * rendez-vous des clientes. Renvoie des moments en millisecondes, dans l'ordre.
 */
export function computeSlots(agenda: Agenda, now: Date, minutes = CALL_MINUTES): number[] {
  const { timezone, minNoticeHours, openDays, breakMinutes, maxPerDay } = agenda
  const first = now.getTime() + minNoticeHours * HOUR
  const last = now.getTime() + openDays * DAY
  const pause = breakMinutes * MINUTE
  const length = minutes * MINUTE
  // Des heures faciles à lire : 9 h, 9 h 30, 10 h
  const step = Math.ceil((minutes + breakMinutes) / 15) * 15 * MINUTE
  const busy = agenda.busy.map(({ startsAt, endsAt }): Range => [startsAt.getTime() - pause, endsAt.getTime() + pause])
  const calls = new Map<string, number>()
  for (const { startsAt, isCall } of agenda.busy) {
    const day = getLocalDay(startsAt.getTime(), timezone)
    if (isCall) calls.set(day, (calls.get(day) ?? 0) + 1)
  }

  const slots: number[] = []
  for (let day = getLocalDay(first, timezone); day <= getLocalDay(last, timezone); day = addDays(day, 1)) {
    if ((calls.get(day) ?? 0) >= maxPerDay) continue
    const closed = [...getRanges(agenda, day, 'BLOCKED'), ...busy]
    for (const [from, to] of getRanges(agenda, day, 'OPEN')) {
      for (let start = from; start + length <= to; start += step) {
        if (start >= first && start <= last && !closed.some(range => overlaps(range, [start, start + length]))) slots.push(start)
      }
    }
  }
  return slots
}

/** Lit l'agenda d'une doula. `ignoreCallId` : l'appel qu'on déplace ne se gêne pas lui-même. */
export async function readAgenda(db: Db, doulaId: string, now: Date, ignoreCallId?: string): Promise<Agenda> {
  const calendar = await db.doulaCalendar.findUniqueOrThrow({
    where: { doulaId },
    include: { doula: { select: { timezone: true } }, hours: true, exceptions: { where: { lastDay: { gte: new Date(now.getTime() - 2 * DAY) } } } },
  })
  const { doula, hours, exceptions, minNoticeHours, openDays, breakMinutes, maxPerDay } = calendar
  // Un jour de marge de chaque côté : le nombre d'appels se compte par journée entière
  const near = { endsAt: { gt: new Date(now.getTime() - DAY) }, startsAt: { lt: new Date(now.getTime() + (openDays + 2) * DAY) } }
  const select = { startsAt: true, endsAt: true }
  const calls = await db.discoveryCall.findMany({ where: { doulaId, status: { not: 'CANCELLED' }, id: { not: ignoreCallId }, ...near }, select })
  const appointments = await db.appointment.findMany({ where: { doulaId, status: { not: 'CANCELLED' }, ...near }, select })
  const sessions = await db.cohortSession.findMany({ where: { cohort: { doulaId }, ...near }, select })
  const toDay = (date: Date) => date.toISOString().slice(0, 10)
  return {
    timezone: doula.timezone, minNoticeHours, openDays, breakMinutes, maxPerDay, hours,
    exceptions: exceptions.map(e => ({ ...e, firstDay: toDay(e.firstDay), lastDay: toDay(e.lastDay) })),
    busy: [...calls.map(call => ({ ...call, isCall: true })), ...[...appointments, ...sessions].map(item => ({ ...item, isCall: false }))],
  }
}

interface SlotOptions { minutes?: number, ignoreCallId?: string, extraBusy?: Agenda['busy'] }
export async function getFreeSlots(db: Db, doulaId: string, now: Date, { minutes, ignoreCallId, extraBusy = [] }: SlotOptions = {}): Promise<number[]> {
  const agenda = await readAgenda(db, doulaId, now, ignoreCallId)
  return computeSlots({ ...agenda, busy: [...agenda.busy, ...extraBusy] }, now, minutes)
}
