import type { AgendaNoticeKind, Prisma, PrismaClient } from '../../prisma/generated/client'
import { buildAgendaMail } from './agenda-mails'
import { isRefused, isSurelyNotSent, MISSED_UNTIL, REMINDER_GAP, SECOND_THOUGHTS } from './call-notices'
import { currentEnrollment } from './doulas'
import { readSettings } from './settings'
import type { SealedMail } from './mail'
import { maySend, seal } from './may-send'
import { logSecurity } from './security-log'
import type { WeeklySenders } from './weekly'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const STALE = 5 * MINUTE
const REMINDERS: AgendaNoticeKind[] = ['DAY_BEFORE', 'HOUR_BEFORE', 'SOON']

/** Une doula arrêtée ne tient plus ces heures : pas de rappel avant qu'elles soient confiées. */
const ACTIVE = { is: { staffStatus: 'ACTIVE' as const } }

const PAUSE = { select: { pausedAt: true, resumedAt: true } } as const
/** Un rappel dont le moment est passé pendant une pause ne part pas à la reprise. */
const getResumed = (journey: { resumedAt: Date | null } | null | undefined) => journey?.resumedAt?.getTime() ?? 0

type Subject = { appointmentId: string } | { sessionId: string }
type Change = Subject & { kind: 'BOOKED' | 'MOVED' | 'CANCELLED', userIds: string[], forStart: Date }

/** Écrit dans la même transaction que le changement. Les messages d'avant ne partent plus : ils annoncent une heure passée. */
export async function planAgendaNotices(tx: Prisma.TransactionClient, { kind, userIds, forStart, ...subject }: Change, now: Date): Promise<void> {
  await tx.agendaNotice.updateMany({ where: { ...subject, kind: { not: 'HANDED_OVER' }, sentAt: null, cancelledAt: null }, data: { cancelledAt: now } })
  const expiresAt = kind === 'CANCELLED' ? new Date(now.getTime() + DAY) : new Date(Math.min(forStart.getTime(), now.getTime() + DAY))
  await tx.agendaNotice.createMany({ data: [...new Set(userIds)].map(userId => ({ ...subject, kind, userId, forStart, expiresAt })) })
}

/** L'ancienne doula : l'invitation d'annulation retire le rendez-vous de son agenda. `startsAt` : l'heure qu'elle y a. */
export async function planHandedOver(tx: Prisma.TransactionClient, { id, doulaId, startsAt }: { id: string, doulaId: string, startsAt: Date }, now: Date): Promise<void> {
  await tx.agendaNotice.createMany({ data: [{ appointmentId: id, kind: 'HANDED_OVER', userId: doulaId, forStart: startsAt, createdAt: now, expiresAt: new Date(now.getTime() + DAY) }] })
}

/** Une absence notée : un mot sans reproche à la mère. Il part dix minutes après, si la doula n'a pas corrigé. */
export async function planMissedAppointment(tx: Prisma.TransactionClient, { id, startsAt, motherId }: { id: string, startsAt: Date, motherId: string }, now: Date): Promise<void> {
  if (now.getTime() - startsAt.getTime() > MISSED_UNTIL) return
  await tx.agendaNotice.createMany({ data: [{ appointmentId: id, kind: 'MISSED', userId: motherId, forStart: startsAt, createdAt: now, expiresAt: new Date(now.getTime() + DAY) }], skipDuplicates: true })
}

/**
 * Les trois rappels, aux délais choisis dans « E-mails et rappels », écrits quand leur moment arrive, à partir de l'agenda du moment. Une séance
 * déplacée, une nouvelle inscrite ou un processus arrêté une heure : rien à rattraper à la main. L'index unique de la base
 * garde un seul rappel par personne et par heure. Une heure choisie après le moment du rappel n'en a pas besoin : sa
 * confirmation vient de partir.
 */
export async function planReminders(db: PrismaClient, now: Date): Promise<void> {
  const { firstReminderHours, lastReminderMinutes, pushReminderMinutes } = await readSettings(db)
  const soon = { status: 'SCHEDULED' as const, startsAt: { gt: now, lte: new Date(now.getTime() + firstReminderHours * HOUR) } }
  const sessions = await db.cohortSession.findMany({
    where: { ...soon, cohort: { doula: ACTIVE } },
    select: { id: true, startsAt: true, datedAt: true, cohort: { select: { doulaId: true, enrollments: { where: { status: 'ACTIVE', endsAt: { gt: now } }, select: { userId: true, startsAt: true, user: { select: { journey: PAUSE } } } } } } },
  })
  const appointments = await db.appointment.findMany({ where: { ...soon, enrollment: { ...currentEnrollment(now), doula: ACTIVE } }, select: { id: true, startsAt: true, datedAt: true, enrollment: { select: { userId: true, doulaId: true, user: { select: { journey: PAUSE } } } } } })
  const items = [
    ...sessions.flatMap(({ id, startsAt, datedAt, cohort }) => [{ userId: cohort.doulaId, startsAt: datedAt, user: null }, ...cohort.enrollments.filter(({ user }) => !user.journey?.pausedAt)]
      .map(person => ({ subject: { sessionId: id }, forStart: startsAt, userId: person.userId, since: Math.max(datedAt.getTime(), person.startsAt.getTime(), getResumed(person.user?.journey)) }))),
    ...appointments.flatMap(({ id, startsAt, datedAt, enrollment }) => [
      ...enrollment.user.journey?.pausedAt ? [] : [{ userId: enrollment.userId, since: Math.max(datedAt.getTime(), getResumed(enrollment.user.journey)) }],
      { userId: enrollment.doulaId, since: datedAt.getTime() },
    ].map(person => ({ subject: { appointmentId: id }, forStart: startsAt, ...person }))),
  ]
  const data = items.flatMap(({ subject, forStart, userId, since }): Prisma.AgendaNoticeCreateManyInput[] => {
    const start = forStart.getTime(), time = now.getTime()
    const plan = (kind: AgendaNoticeKind, before: number, until: number, gap = REMINDER_GAP) => since <= start - before - gap && time >= start - before && time < until ? [{ ...subject, userId, kind, forStart, expiresAt: new Date(until) }] : []
    return [...plan('DAY_BEFORE', firstReminderHours * HOUR, start - lastReminderMinutes * MINUTE), ...plan('HOUR_BEFORE', lastReminderMinutes * MINUTE, start), ...plan('SOON', pushReminderMinutes * MINUTE, start, 0)]
  })
  if (data.length) await db.agendaNotice.createMany({ data, skipDuplicates: true })
}

const isWaiting = (now: Date) => ({
  sentAt: null, cancelledAt: null, expiresAt: { gt: now },
  AND: [{ OR: [{ kind: { not: 'MISSED' } }, { createdAt: { lte: new Date(now.getTime() - SECOND_THOUGHTS) } }] }],
  // Un rappel pris par un processus arrêté ne repart pas : il pourrait partir deux fois
  OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - STALE) }, kind: { notIn: REMINDERS }, tries: { lt: 2 } }],
}) satisfies Prisma.AgendaNoticeWhereInput

export const findDueAgendaNotices = (db: PrismaClient, now: Date) => db.agendaNotice.findMany({ where: isWaiting(now), orderBy: { createdAt: 'asc' }, take: 500, select: { id: true } })

const READ = {
  include: {
    user: { select: { email: true, timezone: true, role: true, staffStatus: true } },
    appointment: { select: { id: true, startsAt: true, endsAt: true, moves: true, status: true, enrollment: { select: { userId: true, doulaId: true, status: true, doula: { select: { firstName: true } } } } } },
    session: { select: { id: true, startsAt: true, endsAt: true, moves: true, status: true, cohort: { select: { doulaId: true, doula: { select: { firstName: true } } } } } },
  },
} satisfies Prisma.AgendaNoticeDefaultArgs
type Row = Prisma.AgendaNoticeGetPayload<typeof READ>

/** Ce message est-il encore vrai, et pour cette personne ? Tout est relu au moment d'envoyer. */
async function isStillTrue(db: PrismaClient, { kind, userId, user, appointment, session, sessionId, forStart }: Row, now: Date): Promise<boolean> {
  const subject = appointment ?? session!
  // Même si son accès vient d'être arrêté. Sauf si le rendez-vous est revenu chez elle, à la même heure
  if (kind === 'HANDED_OVER') return !(appointment!.enrollment.doulaId === userId && subject.status === 'SCHEDULED' && subject.startsAt.getTime() === forStart.getTime())
  if (user.staffStatus === 'DISABLED' || subject.startsAt.getTime() !== forStart.getTime()) return false
  if (subject.status !== (kind === 'CANCELLED' ? 'CANCELLED' : kind === 'MISSED' ? 'NO_SHOW' : 'SCHEDULED')) return false
  if (user.role === 'DOULA') return (appointment?.enrollment.doulaId ?? session!.cohort.doulaId) === userId
  if (appointment) return appointment.enrollment.userId === userId && (kind === 'CANCELLED' || appointment.enrollment.status !== 'ENDED')
  // Un rappel mène au lien visio : seulement une inscrite à jour. Un changement concerne aussi une inscrite suspendue.
  return await db.enrollment.count({ where: { userId, cohort: { sessions: { some: { id: sessionId! } } }, ...currentEnrollment(now), ...REMINDERS.includes(kind) ? { status: 'ACTIVE' } : {} } }) > 0
}

/** Envoie un message, une seule fois. Lève une erreur sans détail si un nouvel essai est utile. */
export async function deliverAgendaNotice(db: PrismaClient, id: string, send: (mail: SealedMail) => Promise<void>, siteUrl: string, now = new Date(), push: WeeklySenders['push'] = async () => false): Promise<'sent' | 'skipped'> {
  const { count } = await db.agendaNotice.updateMany({ where: { id, ...isWaiting(now) }, data: { claimedAt: now, tries: { increment: 1 } } })
  if (!count) return 'skipped'
  const row = await db.agendaNotice.findUniqueOrThrow({ where: { id }, ...READ })
  const isTrue = !row.cancelledAt && await isStillTrue(db, row, now)
  const type = row.appointment ? `appointment:${row.kind}` as const : row.kind === 'MISSED' || row.kind === 'HANDED_OVER' ? null : `session:${row.kind}` as const, isPush = row.kind === 'SOON'
  const permit = isTrue && type ? await maySend(db, type, { userId: row.userId, email: row.user.email, ...isPush ? { push: true } : {} }, now) : null
  if (!permit || (isPush && !await push(row.userId, permit))) {
    await db.agendaNotice.update({ where: { id }, data: { cancelledAt: row.cancelledAt ?? now } })
    return 'skipped'
  }
  if (isPush) {
    await db.agendaNotice.updateMany({ where: { id }, data: { sentAt: new Date() } })
    return 'sent'
  }
  const { id: eventId, startsAt, endsAt, moves } = row.appointment ?? row.session!, { firstName: doula } = row.appointment?.enrollment.doula ?? row.session!.cohort.doula
  try {
    await send(seal(buildAgendaMail({ kind: row.kind, to: row.user.email, zone: row.user.timezone, event: { id: eventId, startsAt: row.forStart, endsAt: new Date(row.forStart.getTime() + endsAt.getTime() - startsAt.getTime()), moves }, doula, isGroup: row.session !== null, isDoula: row.user.role === 'DOULA', siteUrl }, now), permit, siteUrl, `agenda-${id}`))
  }
  catch (error) {
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('email_failed', { userId: row.userId, reason: again ? 'agenda_notice' : 'agenda_notice uncertain' })
    // Refusé ou incertain : il reste pris. Un rappel annulé ici serait écrit à nouveau, minute après minute.
    if (isRefused(error)) await db.agendaNotice.update({ where: { id }, data: { tries: 2 } })
    if (!again) return 'skipped'
    await db.agendaNotice.updateMany({ where: { id, claimedAt: now }, data: { claimedAt: null, tries: { decrement: 1 } } })
    // Sans la cause : elle peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await db.agendaNotice.updateMany({ where: { id }, data: { sentAt: new Date() } })
  return 'sent'
}
