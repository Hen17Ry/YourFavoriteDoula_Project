import type { Redis } from 'ioredis'
import type { AppointmentStatus, Prisma, PrismaClient } from '../../prisma/generated/client'
import { APPOINTMENT_MINUTES, canChange } from '../../shared/utils/agenda'
import { planAgendaNotices, planHandedOver, planMissedAppointment } from './agenda-notices'
import { lockAgendas, takenOnOverlap } from './calls'
import { currentEnrollment, isBookable } from './doulas'
import { readHeld } from './holds'
import { recordEvent } from './journal'
import { findBusyRange, getFreeSlots } from './slots'

type Db = PrismaClient | Prisma.TransactionClient
const LENGTH = APPOINTMENT_MINUTES * 60_000

export interface AppointmentBalance {
  /** Achetés - tenus. */
  remaining: number
  /** Achetés - tenus - prévus. */
  bookable: number
}

/**
 * Les annulations et les absences ne coûtent rien.
 * Un rendez-vous passé mais encore SCHEDULED reste compté, tant que la doula n'a pas dit s'il a été tenu.
 */
export async function getAppointmentBalance(db: Db, enrollmentId: string): Promise<AppointmentBalance> {
  const { includedAppointments } = await db.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { includedAppointments: true } })
  const completed = await db.appointment.count({ where: { enrollmentId, status: 'COMPLETED' } })
  const scheduled = await db.appointment.count({ where: { enrollmentId, status: 'SCHEDULED' } })
  const remaining = includedAppointments - completed
  return { remaining, bookable: remaining - scheduled }
}

/** Pourquoi elle peut, ou ne peut pas, réserver maintenant. */
export type BookingState = 'open' | 'suspended' | 'absences' | 'none'
const ACCESS = { id: true, userId: true, doulaId: true, status: true, endsAt: true, includedAppointments: true, bookingReopenedAt: true } satisfies Prisma.EnrollmentSelect
type Access = Prisma.EnrollmentGetPayload<{ select: typeof ACCESS }>

/** L'accès qui donne droit à des rendez-vous : un accès actif d'abord, puis le plus long. Null : aucun. */
export async function findBookingAccess(db: Db, motherId: string, now: Date): Promise<Access | null> {
  const rows = await db.enrollment.findMany({ where: { userId: motherId, includedAppointments: { gt: 0 }, ...currentEnrollment(now) }, orderBy: [{ endsAt: 'desc' }, { id: 'asc' }], select: ACCESS })
  return rows.find(({ status }) => status === 'ACTIVE') ?? rows[0] ?? null
}

/** Règle décidée le 26 décembre 2026 : deux absences, réglable dans « Réglages ». */
export const readAbsenceLimit = async (db: Db) => (await db.setting.findUnique({ where: { id: 1 }, select: { absenceLimit: true } }))?.absenceLimit ?? 2

export const countAbsences = (db: Db, { id, bookingReopenedAt }: Pick<Access, 'id' | 'bookingReopenedAt'>) =>
  db.appointment.count({ where: { enrollmentId: id, status: 'NO_SHOW', startsAt: { gt: bookingReopenedAt ?? new Date(0) } } })

export async function getBookingState(db: Db, access: Access): Promise<BookingState> {
  if (access.status !== 'ACTIVE') return 'suspended'
  if (await countAbsences(db, access) >= await readAbsenceLimit(db)) return 'absences'
  return (await getAppointmentBalance(db, access.id)).bookable > 0 ? 'open' : 'none'
}

/** Heures libres de sa doula, jusqu'à la fin de son accès. Une heure gardée pour un appel n'est pas libre. */
export async function getAppointmentSlots(db: Db, redis: Redis, { doulaId, endsAt }: Pick<Access, 'doulaId' | 'endsAt'>, now: Date, ignoreAppointmentId?: string): Promise<number[]> {
  if (!await isBookable(db, doulaId)) return []
  const extraBusy = await readHeld(redis, doulaId, now)
  const slots = await getFreeSlots(db, doulaId, now, { purpose: 'APPOINTMENTS', minutes: APPOINTMENT_MINUTES, ignoreAppointmentId, extraBusy })
  return slots.filter(slot => slot + LENGTH <= endsAt.getTime())
}

const toTimes = (startsAt: Date, now: Date) => ({ startsAt, endsAt: new Date(startsAt.getTime() + LENGTH), datedAt: now })
/** L'agenda d'abord, l'accès ensuite : toujours dans cet ordre. */
const lockAccess = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT 1 FROM enrollments WHERE id = ${id}::uuid FOR UPDATE`

export type BookingResult = { status: 'done', id: string } | { status: 'taken' | 'closed' | Exclude<BookingState, 'open'> }

/** Seule façon de réserver. Le verrou met deux demandes à la suite : la seconde voit la première, et le solde ne se dépasse pas. */
export async function bookAppointment(db: PrismaClient, redis: Redis, motherId: string, startsAt: Date, now = new Date()): Promise<BookingResult> {
  const found = await findBookingAccess(db, motherId, now)
  if (!found) return { status: 'closed' }
  return takenOnOverlap<BookingResult>(db.$transaction(async (tx) => {
    await lockAgendas(tx, found.doulaId)
    await lockAccess(tx, found.id)
    const access = await findBookingAccess(tx, motherId, now)
    if (!access) return { status: 'closed' as const }
    // Confiée à une autre doula depuis l'ouverture de la page
    if (access.id !== found.id || access.doulaId !== found.doulaId) return { status: 'taken' as const }
    const state = await getBookingState(tx, access)
    if (state !== 'open') return { status: state }
    if (!(await getAppointmentSlots(tx, redis, access, now)).includes(startsAt.getTime())) return { status: 'taken' as const }
    const { id } = await tx.appointment.create({ data: { enrollmentId: access.id, doulaId: access.doulaId, ...toTimes(startsAt, now) } })
    await planAgendaNotices(tx, { kind: 'BOOKED', userIds: [motherId, access.doulaId], appointmentId: id, forStart: startsAt }, now)
    return { status: 'done' as const, id }
  }))
}

/** Qui agit : la mère sur ses rendez-vous, ou la doula actuelle sur ceux de ses clientes. */
export type Actor = { motherId: string } | { doulaId: string }
const owned = (actor: Actor, now: Date) => ({ enrollment: { ...currentEnrollment(now), ...'motherId' in actor ? { userId: actor.motherId } : { doulaId: actor.doulaId } } }) satisfies Prisma.AppointmentWhereInput
const WITH_ACCESS = { include: { enrollment: { select: ACCESS } } } as const
export type ChangeResult = 'done' | 'unknown' | 'late' | 'ended' | 'taken' | 'suspended'

/** Relit le rendez-vous sous les deux verrous, puis vérifie qu'il peut encore changer. */
async function withUpcoming(db: PrismaClient, actor: Actor, id: string, now: Date, work: (tx: Prisma.TransactionClient, row: Prisma.AppointmentGetPayload<typeof WITH_ACCESS>) => Promise<ChangeResult>): Promise<ChangeResult> {
  const found = await db.appointment.findFirst({ where: { id, ...owned(actor, now) }, ...WITH_ACCESS })
  if (!found) return 'unknown'
  const result = await takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgendas(tx, found.doulaId, found.enrollment.doulaId)
    await lockAccess(tx, found.enrollmentId)
    const row = await tx.appointment.findFirst({ where: { id, ...owned(actor, now) }, ...WITH_ACCESS })
    if (!row) return 'unknown'
    if (row.enrollment.doulaId !== found.enrollment.doulaId) return 'taken'
    if (row.status !== 'SCHEDULED' || row.startsAt <= now) return 'ended'
    if ('motherId' in actor && !canChange(row.startsAt, now.getTime())) return 'late'
    return work(tx, row)
  }))
  return typeof result === 'object' ? 'taken' : result
}

/** Heures où ce rendez-vous peut aller, la sienne non comprise. Null : il n'existe pas pour cette personne. */
export async function getAppointmentMoveSlots(db: PrismaClient, redis: Redis, actor: Actor, id: string, now = new Date()): Promise<number[] | null> {
  const row = await db.appointment.findFirst({ where: { id, status: 'SCHEDULED', startsAt: { gt: now }, ...owned(actor, now) }, ...WITH_ACCESS })
  return row && (await getAppointmentSlots(db, redis, row.enrollment, now, id)).filter(slot => slot !== row.startsAt.getTime())
}

export const moveAppointment = (db: PrismaClient, redis: Redis, actor: Actor, id: string, startsAt: Date, now = new Date()): Promise<ChangeResult> =>
  withUpcoming(db, actor, id, now, async (tx, { enrollment, ...row }) => {
    if (enrollment.status !== 'ACTIVE') return 'suspended'
    if (row.startsAt.getTime() === startsAt.getTime()) return 'done'
    if (!(await getAppointmentSlots(tx, redis, enrollment, now, id)).includes(startsAt.getTime())) return 'taken'
    await tx.appointment.update({ where: { id }, data: { ...toTimes(startsAt, now), doulaId: enrollment.doulaId, moves: { increment: 1 } } })
    await planAgendaNotices(tx, { kind: 'MOVED', userIds: [enrollment.userId, enrollment.doulaId], appointmentId: id, forStart: startsAt }, now)
    return 'done'
  })

export const cancelAppointment = (db: PrismaClient, actor: Actor, id: string, now = new Date()): Promise<ChangeResult> =>
  withUpcoming(db, actor, id, now, async (tx, { enrollment, startsAt }) => {
    await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED', moves: { increment: 1 } } })
    // Les deux, même celle qui annule : cet e-mail retire aussi l'heure de son calendrier
    await planAgendaNotices(tx, { kind: 'CANCELLED', userIds: [enrollment.userId, enrollment.doulaId], appointmentId: id, forStart: startsAt }, now)
    return 'done'
  })

/** Annule les rendez-vous à venir d'un accès : remboursement, ou décision de l'administrateur. À appeler dans la transaction. */
export async function cancelUpcoming(tx: Prisma.TransactionClient, enrollmentId: string, now: Date): Promise<number> {
  await lockAccess(tx, enrollmentId)
  const { userId, doulaId } = await tx.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { userId: true, doulaId: true } })
  const rows = await tx.appointment.findMany({ where: { enrollmentId, status: 'SCHEDULED', startsAt: { gt: now } }, select: { id: true, startsAt: true } })
  for (const { id, startsAt } of rows) {
    await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED', moves: { increment: 1 } } })
    await planAgendaNotices(tx, { kind: 'CANCELLED', userIds: [userId, doulaId], appointmentId: id, forStart: startsAt }, now)
  }
  return rows.length
}

/** `keep` : même heure. `cancel` : annulé. Une date : une autre heure libre chez la nouvelle doula. */
export interface AppointmentChoice { id: string, to: 'keep' | 'cancel' | Date }

const upcomingOf = (enrollment: Prisma.EnrollmentWhereInput, now: Date) => ({ enrollment, status: 'SCHEDULED', startsAt: { gt: now } }) satisfies Prisma.AppointmentWhereInput

/**
 * Les rendez-vous à venir suivent la cliente chez sa nouvelle doula. Sans choix écrit, ceux qui tombent sur une heure déjà
 * prise sont annulés : la mère est prévenue et le rendez-vous lui est rendu. À appeler après le changement de doula, agendas
 * verrouillés.
 */
export async function handOverAppointments(tx: Prisma.TransactionClient, enrollment: Prisma.EnrollmentWhereInput, doulaId: string, now: Date, given?: { choices: AppointmentChoice[], redis: Redis }): Promise<'done' | 'changed' | 'taken'> {
  const rows = await tx.appointment.findMany({ where: upcomingOf(enrollment, now), orderBy: { startsAt: 'asc' }, include: { enrollment: { select: ACCESS } } })
  if (given && (given.choices.length !== rows.length || rows.some(({ id }) => !given.choices.some(choice => choice.id === id)))) return 'changed'
  const plan = rows.map(row => ({ row, to: given?.choices.find(({ id }) => id === row.id)?.to ?? 'keep' as const }))
  // Les annulations et les heures gardées d'abord : un rendez-vous déplacé voit ensuite l'agenda tel qu'il sera
  for (const { row, to } of plan.sort((a, b) => Number(a.to instanceof Date) - Number(b.to instanceof Date))) {
    const { id, startsAt } = row, users = [row.enrollment.userId]
    if (row.doulaId !== doulaId) await planHandedOver(tx, { id, doulaId: row.doulaId, startsAt }, now)
    if (to instanceof Date) {
      if (!(await getAppointmentSlots(tx, given!.redis, { doulaId, endsAt: row.enrollment.endsAt }, now, id)).includes(to.getTime())) return 'taken'
      await tx.appointment.update({ where: { id }, data: { ...toTimes(to, now), doulaId, moves: { increment: 1 } } })
      await planAgendaNotices(tx, { kind: 'MOVED', userIds: users, appointmentId: id, forStart: to }, now)
      continue
    }
    const isFree = to === 'keep' && await findBusyRange(tx, doulaId, [row]) === -1
    if (to === 'keep' && !isFree && given) return 'taken'
    // Le numéro avance aussi : le calendrier de l'ancienne doula accepte alors l'annulation
    if (isFree) await tx.appointment.update({ where: { id }, data: { doulaId, moves: { increment: 1 } } })
    else {
      await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED', moves: { increment: 1 } } })
      await planAgendaNotices(tx, { kind: 'CANCELLED', userIds: users, appointmentId: id, forStart: startsAt }, now)
    }
  }
  return 'done'
}

/** Avant de confier une cliente : ses rendez-vous à venir, lesquels tombent bien, et les heures libres chez la nouvelle doula. */
export async function previewHandOver(db: PrismaClient, redis: Redis, enrollmentId: string, doulaId: string, now = new Date()) {
  const access = await db.enrollment.findFirst({ where: { id: enrollmentId, cohortId: null, ...currentEnrollment(now) }, select: ACCESS })
  if (!access) return null
  const rows = await db.appointment.findMany({ where: upcomingOf({ id: enrollmentId }, now), orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true, endsAt: true } })
  const appointments = []
  for (const row of rows) appointments.push({ id: row.id, startsAt: row.startsAt, isFree: await findBusyRange(db, doulaId, [row]) === -1 })
  return { appointments, slots: rows.length ? (await getAppointmentSlots(db, redis, { doulaId, endsAt: access.endsAt }, now)).map(slot => new Date(slot).toISOString()) : [] }
}

/** Accès suspendu : l'administrateur garde les rendez-vous prévus, en ne faisant rien, ou les annule. `expected` : leur nombre à l'écran. */
export function cancelSuspended(db: PrismaClient, adminId: string, orderId: string, expected: number, now = new Date()): Promise<'done' | 'unknown' | 'changed'> {
  return db.$transaction(async (tx) => {
    const access = await tx.enrollment.findFirst({ where: { orderId, status: 'SUSPENDED' }, select: { id: true, _count: { select: { appointments: { where: { status: 'SCHEDULED', startsAt: { gt: now } } } } } } })
    if (!access) return 'unknown'
    if (access._count.appointments !== expected) return 'changed'
    const cancelled = await cancelUpcoming(tx, access.id, now)
    if (cancelled) await recordEvent(tx, { actorId: adminId, action: 'appointments_cancelled', details: { cancelled } })
    return 'done'
  })
}

/** Ces états occupent un des rendez-vous achetés. */
const COUNTS: AppointmentStatus[] = ['SCHEDULED', 'COMPLETED']
export type MarkResult = 'done' | 'unknown' | 'none' | 'taken' | 'ended' | 'closed'

/**
 * La doula note ce qui s'est passé, ou remet un rendez-vous annulé en « prévu ». Quand le nouvel état occupe un rendez-vous
 * acheté et pas l'ancien, le nombre restant est revérifié. La base refuse un conflit d'horaire.
 */
export async function markAppointment(db: PrismaClient, doulaId: string, id: string, status: AppointmentStatus, now = new Date()): Promise<MarkResult> {
  const found = await db.appointment.findFirst({ where: { id, ...owned({ doulaId }, now) }, select: { enrollmentId: true, doulaId: true } })
  if (!found) return 'unknown'
  const result = await takenOnOverlap(db.$transaction(async (tx): Promise<MarkResult> => {
    await lockAgendas(tx, found.doulaId, doulaId)
    await lockAccess(tx, found.enrollmentId)
    const row = await tx.appointment.findFirst({ where: { id, ...owned({ doulaId }, now) }, ...WITH_ACCESS })
    if (!row) return 'unknown'
    if (row.status === status) return 'done'
    // Avant l'heure, on remet en « prévu ». Après, on dit ce qui s'est passé.
    if ((status === 'SCHEDULED') !== (row.startsAt > now)) return 'ended'
    if (!COUNTS.includes(row.status) && COUNTS.includes(status) && (await getAppointmentBalance(tx, row.enrollmentId)).bookable <= 0) return 'none'
    if (status === 'SCHEDULED') {
      if (row.enrollment.status !== 'ACTIVE' || row.endsAt > row.enrollment.endsAt) return 'closed'
      await tx.appointment.update({ where: { id }, data: { status, doulaId, datedAt: now, moves: { increment: 1 } } })
      await planAgendaNotices(tx, { kind: 'BOOKED', userIds: [row.enrollment.userId, doulaId], appointmentId: id, forStart: row.startsAt }, now)
      return 'done'
    }
    await tx.appointment.update({ where: { id }, data: { status } })
    if (status === 'NO_SHOW') await planMissedAppointment(tx, { id, startsAt: row.startsAt, motherId: row.enrollment.userId }, now)
    return 'done'
  }))
  return typeof result === 'object' ? 'taken' : result
}

/** Après trop d'absences : la doula rouvre la réservation, une fois qu'elles en ont parlé. */
export async function reopenBooking(db: PrismaClient, doulaId: string, enrollmentId: string, now = new Date()): Promise<boolean> {
  return (await db.enrollment.updateMany({ where: { id: enrollmentId, doulaId, ...currentEnrollment(now) }, data: { bookingReopenedAt: now } })).count === 1
}
