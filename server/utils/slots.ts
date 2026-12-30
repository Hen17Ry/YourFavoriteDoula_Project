import type { ExceptionKind, Prisma, PrismaClient } from '../../prisma/generated/client'
import { addDays, fromLocal, getLocalDay, getWeekday } from '../../shared/utils/zones'
import { readSettings } from './settings'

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
  /** Durée d'un appel, choisie par l'administrateur. */
  callMinutes: number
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
 * Seul calcul des créneaux libres, pour l'affichage comme pour la réservation, des appels comme des
 * rendez-vous. Renvoie des moments en millisecondes, dans l'ordre.
 */
export function computeSlots(agenda: Agenda, now: Date, minutes = agenda.callMinutes): number[] {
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

/** À quoi doivent servir les créneaux : chaque plage de la doula dit si elle reçoit des appels, des rendez-vous, ou les deux. */
export type SlotPurpose = 'CALLS' | 'APPOINTMENTS'
interface AgendaOptions { purpose?: SlotPurpose, ignoreCallId?: string, ignoreAppointmentId?: string }

/** Lit l'agenda d'une doula. `ignoreCallId`, `ignoreAppointmentId` : ce qu'on déplace ne se gêne pas lui-même. */
export async function readAgenda(db: Db, doulaId: string, now: Date, { purpose = 'CALLS', ignoreCallId, ignoreAppointmentId }: AgendaOptions = {}): Promise<Agenda> {
  const forPurpose = { purpose: { in: ['BOTH' as const, purpose] } }
  const calendar = await db.doulaCalendar.findUniqueOrThrow({
    where: { doulaId },
    include: { doula: { select: { timezone: true } }, hours: { where: forPurpose }, exceptions: { where: { ...forPurpose, lastDay: { gte: new Date(now.getTime() - 2 * DAY) } } } },
  })
  const { doula, hours, exceptions, breakMinutes } = calendar
  // Le plafond du jour est celui des appels découverte
  const maxPerDay = purpose === 'CALLS' ? calendar.maxPerDay : Infinity
  // Les limites de l'entreprise s'ajoutent aux siennes : la plus stricte gagne
  const company = await readSettings(db)
  const minNoticeHours = Math.max(calendar.minNoticeHours, company.minNoticeHours)
  const openDays = Math.min(calendar.openDays, company.openDays)
  // Une marge de chaque côté : les appels se comptent par journée entière, et par semaine entière
  const near = { endsAt: { gt: new Date(now.getTime() - 8 * DAY) }, startsAt: { lt: new Date(now.getTime() + (openDays + 2) * DAY) } }
  const select = { startsAt: true, endsAt: true }
  const calls = await db.discoveryCall.findMany({ where: { doulaId, status: { not: 'CANCELLED' }, id: { not: ignoreCallId }, ...near }, select })
  const appointments = await db.appointment.findMany({ where: { doulaId, status: { not: 'CANCELLED' }, id: { not: ignoreAppointmentId }, ...near }, select })
  const sessions = await db.cohortSession.findMany({ where: { cohort: { doulaId }, status: 'SCHEDULED', ...near }, select })
  const toDay = (date: Date) => date.toISOString().slice(0, 10)
  return {
    timezone: doula.timezone, minNoticeHours, openDays, breakMinutes, maxPerDay, callMinutes: company.callMinutes, hours,
    exceptions: exceptions.map(e => ({ ...e, firstDay: toDay(e.firstDay), lastDay: toDay(e.lastDay) })),
    busy: [...calls.map(call => ({ ...call, isCall: true })), ...[...appointments, ...sessions].map(item => ({ ...item, isCall: false }))],
  }
}

/** Lundi de la semaine d'un moment, à l'heure de ce fuseau. */
export function getWeek(time: number, zone: string): string {
  const day = getLocalDay(time, zone)
  return addDays(day, 1 - getWeekday(day))
}

export interface TimeRange { startsAt: Date, endsAt: Date }

/**
 * Rang de la première de ces heures où la doula est déjà occupée, ou -1. Sans limite de date : un groupe se
 * prépare des mois à l'avance. La base refait ce contrôle à l'écriture. `ignore` : le groupe ou la séance qu'on modifie.
 */
export async function findBusyRange(db: Db, doulaId: string, ranges: TimeRange[], ignore: { cohortId?: string, sessionId?: string } = {}): Promise<number> {
  if (!ranges.length) return -1
  const OR = ranges.map(({ startsAt, endsAt }) => ({ startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }))
  const select = { startsAt: true, endsAt: true }
  const busy = [
    ...await db.discoveryCall.findMany({ where: { doulaId, status: { not: 'CANCELLED' }, OR }, select }),
    ...await db.appointment.findMany({ where: { doulaId, status: { not: 'CANCELLED' }, OR }, select }),
    ...await db.cohortSession.findMany({ where: { cohort: { doulaId, id: { not: ignore.cohortId } }, id: { not: ignore.sessionId }, status: 'SCHEDULED', OR }, select }),
  ]
  return ranges.findIndex(range => busy.some(item => item.startsAt < range.endsAt && item.endsAt > range.startsAt))
}

interface SlotOptions extends AgendaOptions { minutes?: number, extraBusy?: Agenda['busy'] }
export async function getFreeSlots(db: Db, doulaId: string, now: Date, { minutes, extraBusy = [], ...options }: SlotOptions = {}): Promise<number[]> {
  const agenda = await readAgenda(db, doulaId, now, options)
  return computeSlots({ ...agenda, busy: [...agenda.busy, ...extraBusy] }, now, minutes)
}
