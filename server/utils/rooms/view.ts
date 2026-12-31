import type { PrismaClient } from '../../../prisma/generated/client'
import { getRoomTimes } from '../../../shared/utils/rooms'
import { hasRooms } from './index'
import { acceptsQuestions, listQuestions, listSharedQuestions } from './questions'
import { findMeeting, isEnded, isOpenNow, readRoom, toSubject } from './seats'
import type { Meeting, Caller } from './seats'

/** Où en est ce moment. « early » : la porte n'est pas ouverte. « over » : l'heure est passée, ou la doula a terminé. */
const getState = (meeting: Meeting, hasEnded: boolean, now: Date) => {
  const { opensAt, closesAt } = getRoomTimes(meeting)
  if (meeting.isCancelled) return 'cancelled' as const
  if (meeting.isPhone) return 'phone' as const
  if (now.getTime() < opensAt) return 'early' as const
  return now.getTime() >= closesAt || hasEnded ? 'over' as const : 'open' as const
}

/** Ce que la page d'appel affiche. Jamais le nom de la salle, ni un jeton : ils n'arrivent qu'en entrant. */
export async function readRoomPage(db: PrismaClient, who: Caller, id: string, now = new Date()) {
  const meeting = await findMeeting(db, who, id, now)
  if (!meeting) return null
  const isDoula = who.role === 'DOULA', room = await readRoom(db, meeting), subject = toSubject(meeting)
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: who.userId }, select: { timezone: true } })
  const members = room && isDoula ? await db.roomMember.findMany({ where: { roomId: room.id, excludedAt: { not: null } }, select: { identity: true, userId: true } }) : []
  const settings = await db.setting.findFirst({ select: { backupLinkEnabledAt: true } })
  const own = room && !isDoula ? await db.roomMember.findUnique({ where: { roomId_userId: { roomId: room.id, userId: who.userId } }, select: { excludedAt: true } }) : null
  const state = getState(meeting, !isDoula && isEnded(room, meeting), now)
  return {
    now, timezone, kind: meeting.kind, position: meeting.position, startsAt: meeting.startsAt, endsAt: meeting.endsAt, state, isReady: hasRooms(), doula: meeting.doula.firstName,
    after: isDoula ? meeting.after : null,
    /** Une mère ne voit jamais combien de personnes sont attendues, ni leurs noms, avant d'entrer. */
    guests: isDoula ? meeting.mothers.map(({ firstName }) => firstName) : [],
    out: members.map(({ identity, userId }) => ({ identity, firstName: meeting.mothers.find(({ id }) => id === userId)?.firstName ?? '' })),
    /** Le lien externe : seulement si l'administrateur l'a activé, à l'heure, et jamais à une mère que la doula a fait sortir ni après la fin. */
    backupUrl: settings?.backupLinkEnabledAt && isOpenNow(meeting, now) && state === 'open' && !own?.excludedAt ? meeting.doula.link : null,
    questions: isDoula ? [] : await listQuestions(db, who.userId, subject),
    shared: isDoula ? await listSharedQuestions(db, meeting.mothers, subject) : [],
    accepted: isDoula || await acceptsQuestions(db, who.userId),
  }
}
export type RoomPage = NonNullable<Awaited<ReturnType<typeof readRoomPage>>>
