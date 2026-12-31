import { randomBytes } from 'node:crypto'
import type { Prisma, PrismaClient } from '../../../prisma/generated/client'
import { getRoomTimes, isRoomTime } from '../../../shared/utils/rooms'
import type { RoomKind } from '../../../shared/utils/rooms'
import { currentEnrollment } from '../doulas'
import { isPaused } from '../pause'

type Db = PrismaClient | Prisma.TransactionClient
export interface Caller { userId: string, role: 'MOTHER' | 'DOULA' }

/** Le moment auquel une personne a droit, et sa place dedans. */
export interface Meeting {
  kind: RoomKind
  id: string
  startsAt: Date
  endsAt: Date
  /** Annulé : l'écran le dit, la porte reste fermée. */
  isCancelled: boolean
  isPhone: boolean
  doula: { id: string, firstName: string, link: string | null }
  /** Séance : son numéro. */
  position: number | null
  /** Les mères attendues : une seule, sauf en groupe. */
  mothers: { id: string, firstName: string }[]
  maxPeople: number
  /** Où la doula conclut ou résume, une fois l'appel fini. */
  after: string
}

const DOULA = { select: { id: true, firstName: true, staffStatus: true, calendar: { select: { meetingUrl: true } } } } as const
const MOTHER = { select: { id: true, firstName: true } } as const
type DoulaRow = { id: string, firstName: string, staffStatus: string | null, calendar: { meetingUrl: string | null } | null }
const toDoula = ({ id, firstName, calendar }: DoulaRow) => ({ id, firstName, link: calendar?.meetingUrl ?? null })
const isActive = ({ staffStatus }: DoulaRow) => staffStatus === 'ACTIVE'

async function findCallMeeting(db: Db, { userId, role }: Caller, id: string): Promise<Meeting | null> {
  // Un ancien appel n'a pas de compte, seulement une adresse : c'est le sien si elle l'a confirmée, comme pour findOwnCall()
  const own = role === 'MOTHER' ? await db.user.findUnique({ where: { id: userId }, select: { email: true } }) : null
  if (role === 'MOTHER' && !own) return null
  const row = await db.discoveryCall.findFirst({
    where: { id, ...own ? { OR: [{ userId }, { email: own.email, userId: null }] } : { doulaId: userId } },
    select: { id: true, startsAt: true, endsAt: true, status: true, channel: true, firstName: true, email: true, userId: true, doula: DOULA },
  })
  if (!row || !isActive(row.doula)) return null
  const { startsAt, endsAt, status, channel, firstName, email, doula } = row
  const motherId = own ? userId : row.userId ?? (await db.user.findFirst({ where: { email, role: 'MOTHER' }, select: { id: true } }))?.id
  return { kind: 'call', id, startsAt, endsAt, isCancelled: status === 'CANCELLED', isPhone: channel === 'PHONE', doula: toDoula(doula), position: null, mothers: motherId ? [{ id: motherId, firstName }] : [], maxPeople: 2, after: '/doula/agenda/appels' }
}

async function findAppointmentMeeting(db: Db, { userId, role }: Caller, id: string, now: Date): Promise<Meeting | null> {
  const row = await db.appointment.findFirst({
    where: { id, enrollment: { ...currentEnrollment(now), ...role === 'MOTHER' ? { userId, status: 'ACTIVE' } : { doulaId: userId } } },
    select: { startsAt: true, endsAt: true, status: true, enrollment: { select: { id: true, user: MOTHER, doula: DOULA } } },
  })
  if (!row || !isActive(row.enrollment.doula)) return null
  const { startsAt, endsAt, status, enrollment: { id: clientId, user, doula } } = row
  return { kind: 'appointment', id, startsAt, endsAt, isCancelled: status === 'CANCELLED', isPhone: false, doula: toDoula(doula), position: null, mothers: [user], maxPeople: 2, after: `/doula/mamans/${clientId}` }
}

async function findSessionMeeting(db: Db, { userId, role }: Caller, id: string, now: Date): Promise<Meeting | null> {
  const row = await db.cohortSession.findFirst({
    where: { id, cohort: role === 'MOTHER' ? { enrollments: { some: { userId, ...currentEnrollment(now), status: 'ACTIVE' } } } : { doulaId: userId } },
    select: { startsAt: true, endsAt: true, status: true, position: true, meetingUrl: true, cohort: { select: { id: true, capacity: true, doula: DOULA, enrollments: { where: { ...currentEnrollment(now), status: 'ACTIVE' }, select: { user: MOTHER } } } } },
  })
  if (!row || !isActive(row.cohort.doula)) return null
  // En pause, sa place est gardée, mais la séance n'existe plus pour elle
  if (role === 'MOTHER' && await isPaused(db, userId)) return null
  const { startsAt, endsAt, status, position, meetingUrl, cohort: { id: cohortId, capacity, doula, enrollments } } = row
  const mothers = [...new Map(enrollments.map(({ user }) => [user.id, user])).values()]
  return { kind: 'session', id, startsAt, endsAt, isCancelled: status === 'CANCELLED', isPhone: false, doula: { ...toDoula(doula), link: meetingUrl }, position, mothers, maxPeople: Math.max(capacity, mothers.length) + 1, after: `/doula/groupes/${cohortId}` }
}

/**
 * Seule décision d'accès à une salle. Tout est relu dans la base : l'identité, le lien avec ce moment, l'accès encore ouvert, la doula
 * encore active. Le moment d'une autre répond comme s'il n'existait pas. L'administrateur et le relecteur n'ont aucune entrée ici.
 */
export async function findMeeting(db: Db, who: Caller, id: string, now = new Date()): Promise<Meeting | null> {
  return await findCallMeeting(db, who, id) ?? await findAppointmentMeeting(db, who, id, now) ?? await findSessionMeeting(db, who, id, now)
}

/** Peut-on être dans la salle à cet instant ? La même règle pour entrer et pour rester. */
export const isOpenNow = (meeting: Meeting, now: Date) => !meeting.isCancelled && !meeting.isPhone && isRoomTime(meeting, now.getTime())

/** La doula a terminé ce moment-ci. Une fin d'avant un déplacement ne compte pas. */
export const isEnded = (room: { endedAt: Date | null } | null, meeting: Meeting) => Boolean(room?.endedAt && room.endedAt.getTime() >= getRoomTimes(meeting).opensAt)

const COLUMN = { call: 'callId', appointment: 'appointmentId', session: 'sessionId' } as const
export type MeetingSubject = { callId: string } | { appointmentId: string } | { sessionId: string }
export const toSubject = ({ kind, id }: Pick<Meeting, 'kind' | 'id'>) => ({ [COLUMN[kind]]: id }) as MeetingSubject

/** 24 octets au hasard : le nom ne dit ni qui, ni quoi, et ne se devine pas. */
const newName = () => randomBytes(24).toString('base64url')
const newIdentity = () => randomBytes(12).toString('base64url')

const findRoom = (db: Db, meeting: Pick<Meeting, 'kind' | 'id'>) => db.room.findFirst({ where: toSubject(meeting) })
export const readRoom = findRoom
/** Deux entrées en même temps : une seule crée, l'autre retrouve. */
export async function ensureRoom(db: PrismaClient, meeting: Meeting) {
  await db.room.createMany({ data: [{ name: newName(), ...toSubject(meeting) }], skipDuplicates: true })
  return (await findRoom(db, meeting))!
}
export async function ensureMember(db: PrismaClient, roomId: string, userId: string) {
  await db.roomMember.createMany({ data: [{ roomId, userId, identity: newIdentity() }], skipDuplicates: true })
  return db.roomMember.findUniqueOrThrow({ where: { roomId_userId: { roomId, userId } } })
}
