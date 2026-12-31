import type { PrismaClient } from '../../../prisma/generated/client'
import { logSecurity } from '../security-log'
import { RoomsDown } from './provider'
import type { RoomEvent, RoomProvider } from './provider'
import { ensureMember, ensureRoom, findMeeting, isEnded, isOpenNow, readRoom } from './seats'
import type { Caller, Meeting } from './seats'

const DAY = 24 * 60 * 60_000
/** Les événements servent à ne pas en traiter un deux fois, et à comprendre une panne récente. */
const EVENTS_KEPT = 30 * DAY

export type Entry
  = | { status: 'unknown' | 'closed' | 'waiting' | 'excluded' }
    | { status: 'ready', token: string }

/**
 * Entrer. La doula ouvre la salle ; une mère n'obtient un jeton que si sa doula y est. Tant qu'elle attend, elle n'a rien qui
 * permette d'entrer, et la page redemande. Un jeton vaut pour cette personne, cette salle, deux minutes.
 */
export async function enterRoom(db: PrismaClient, rooms: RoomProvider, who: Caller, id: string, now = new Date()): Promise<Entry> {
  const meeting = await findMeeting(db, who, id, now)
  if (!meeting) return { status: 'unknown' }
  if (!isOpenNow(meeting, now)) return { status: 'closed' }
  const isDoula = who.role === 'DOULA'
  const room = await ensureRoom(db, meeting), member = await ensureMember(db, room.id, who.userId)
  if (member.excludedAt) return { status: 'excluded' }
  if (isDoula) {
    await rooms.open(room.name, meeting.maxPeople)
    // Terminée trop tôt : la doula la rouvre en revenant
    await db.room.update({ where: { id: room.id }, data: { openedAt: room.openedAt ?? now, endedAt: null } })
  }
  else if (isEnded(room, meeting)) return { status: 'closed' }
  else if (!room.openedAt || room.endedAt) {
    // Rien n'est ouvert : on demande quand même si le service répond, pour ne pas faire attendre une mère devant une panne
    await rooms.check()
    return { status: 'waiting' }
  }
  else if (!await isDoulaThere(db, rooms, room, meeting.doula.id)) return { status: 'waiting' }
  const firstName = isDoula ? meeting.doula.firstName : meeting.mothers.find(({ id }) => id === who.userId)!.firstName
  return { status: 'ready', token: await rooms.makeToken({ room: room.name, identity: member.identity, firstName, isDoula }) }
}

async function isDoulaThere(db: PrismaClient, rooms: RoomProvider, room: { id: string, name: string }, doulaId: string): Promise<boolean> {
  const doula = await db.roomMember.findUnique({ where: { roomId_userId: { roomId: room.id, userId: doulaId } }, select: { identity: true } })
  return doula !== null && Boolean((await rooms.listPeople(room.name))?.some(({ identity }) => identity === doula.identity))
}

/** Ce que la doula peut faire dans sa propre salle. Null : ce n'est pas la sienne, ou elle n'existe pas encore. */
async function findOwnRoom(db: PrismaClient, doulaId: string, id: string, now: Date) {
  const meeting = await findMeeting(db, { userId: doulaId, role: 'DOULA' }, id, now)
  const room = meeting && await readRoom(db, meeting)
  return room ? { meeting: meeting!, room } : null
}
/** Une mère de cette salle, désignée par le numéro que la doula voit. Jamais la doula elle-même. */
const findGuest = (db: PrismaClient, roomId: string, doulaId: string, identity: string) =>
  db.roomMember.findFirst({ where: { roomId, identity, userId: { not: doulaId } } })

/** « Terminer pour toutes ». Ne conclut rien d'autre : ni l'appel, ni une vente. */
export async function endRoom(db: PrismaClient, rooms: RoomProvider, doulaId: string, id: string, now = new Date()): Promise<boolean> {
  const own = await findOwnRoom(db, doulaId, id, now)
  if (!own) return false
  await db.room.update({ where: { id: own.room.id }, data: { endedAt: now } })
  await rooms.close(own.room.name)
  await leaveAll(db, own.room.id, now)
  return true
}
const leaveAll = (db: PrismaClient, roomId: string, now: Date) => db.roomMember.updateMany({ where: { roomId, joinedAt: { not: null }, leftAt: null }, data: { leftAt: now } })

/** Coupe le micro d'une mère. Aucune fonction ne l'allume : elle seule peut le rouvrir. */
export async function muteGuest(db: PrismaClient, rooms: RoomProvider, doulaId: string, id: string, identity: string, now = new Date()): Promise<boolean> {
  const own = await findOwnRoom(db, doulaId, id, now), guest = own && await findGuest(db, own.room.id, doulaId, identity)
  if (!guest) return false
  const person = (await rooms.listPeople(own.room.name))?.find(person => person.identity === identity)
  if (person) await rooms.mute(own.room.name, person)
  return true
}

/** Fait sortir une mère, ou la laisse revenir. Écrit d'abord : un retour immédiat trouve déjà la porte fermée. */
export async function excludeGuest(db: PrismaClient, rooms: RoomProvider, doulaId: string, id: string, identity: string, isOut: boolean, now = new Date()): Promise<boolean> {
  const own = await findOwnRoom(db, doulaId, id, now), guest = own && await findGuest(db, own.room.id, doulaId, identity)
  if (!guest) return false
  await db.roomMember.update({ where: { id: guest.id }, data: { excludedAt: isOut ? now : null } })
  if (isOut) await rooms.remove(own.room.name, identity)
  return true
}

/**
 * Un fait annoncé par le service vidéo, une seule fois. Seulement la présence, le début, la fin et les incidents. Les annonces
 * peuvent arriver en retard ou dans le désordre : une vieille arrivée n'efface pas un départ plus récent.
 */
export async function applyRoomEvent(db: PrismaClient, { id, type, room: name, identity, at }: RoomEvent): Promise<'done' | 'already' | 'unknown'> {
  return db.$transaction(async (tx) => {
    const room = await tx.room.findUnique({ where: { name }, select: { id: true } })
    if (!room) return 'unknown'
    if (!(await tx.roomEvent.createMany({ data: [{ id, roomId: room.id, type, at }], skipDuplicates: true })).count) return 'already'
    await tx.$queryRaw`SELECT 1 FROM rooms WHERE id = ${room.id}::uuid FOR UPDATE`
    const member = identity ? await tx.roomMember.findFirst({ where: { roomId: room.id, identity }, include: { user: { select: { role: true } } } }) : null
    if (type === 'joined' && member) {
      const isBack = !member.leftAt || member.leftAt <= at
      await tx.roomMember.update({ where: { id: member.id }, data: { joinedAt: member.joinedAt && member.joinedAt < at ? member.joinedAt : at, ...isBack ? { leftAt: null } : {} } })
      // Le début : quand la doula et une mère sont là toutes les deux
      const there = await tx.roomMember.findMany({ where: { roomId: room.id, joinedAt: { not: null }, leftAt: null }, select: { user: { select: { role: true } } } })
      if (isBack && new Set(there.map(({ user }) => user.role)).size > 1) await tx.room.updateMany({ where: { id: room.id, startedAt: null }, data: { startedAt: at } })
    }
    if (type === 'left' && member?.joinedAt) await tx.roomMember.updateMany({ where: { id: member.id, joinedAt: { lte: at } }, data: { leftAt: at } })
    if (type === 'failed') logSecurity('room_incident', { reason: 'connection' })
    return 'done'
  })
}

/**
 * Relit chaque salle ouverte, plusieurs fois par minute : accès retiré, rendez-vous annulé ou déplacé, compte bloqué ou supprimé, heure
 * passée. Qui n'a plus le droit d'entrer n'a plus le droit de rester. Rattrape aussi une annonce perdue. Renvoie combien de personnes sont sorties.
 */
export async function sweepRooms(db: PrismaClient, rooms: RoomProvider, now = new Date()): Promise<number> {
  const open = await db.room.findMany({ where: { openedAt: { not: null }, endedAt: null }, include: { members: { include: { user: { select: { id: true, role: true } } } } } })
  let removed = 0
  for (const room of open) {
    try {
      const id = (room.callId ?? room.appointmentId ?? room.sessionId)!
      // Confiée à une autre pendant l'appel : l'ancienne doula est encore dans la liste, celle d'aujourd'hui seule compte
      let meeting: Meeting | null = null
      for (const { userId, user } of room.members) if (user.role === 'DOULA') meeting ??= await findMeeting(db, { userId, role: 'DOULA' }, id, now)
      const people = await rooms.listPeople(room.name)
      // La doula n'y a plus droit : personne ne reste seule dans une salle sans hôte
      if (!people && meeting && isOpenNow(meeting, now)) {
        // Le service vidéo a redémarré, ou tout le monde est parti : la doula rouvrira en revenant
        await leaveAll(db, room.id, now)
        continue
      }
      if (!meeting || !isOpenNow(meeting, now)) {
        if (people) await rooms.close(room.name)
        removed += people?.length ?? 0
        await db.room.updateMany({ where: { id: room.id, endedAt: null }, data: { endedAt: now } })
        await leaveAll(db, room.id, now)
        continue
      }
      for (const { identity } of people!) {
        const member = room.members.find(member => member.identity === identity)
        const isAllowed = member && !member.excludedAt && (member.user.role === 'DOULA' ? member.userId === meeting.doula.id : await findMeeting(db, { userId: member.userId, role: 'MOTHER' }, id, now))
        if (isAllowed) continue
        await rooms.remove(room.name, identity)
        removed++
      }
      const there = people!.map(({ identity }) => identity)
      await db.roomMember.updateMany({ where: { roomId: room.id, joinedAt: { not: null, lt: new Date(now.getTime() - 60_000) }, leftAt: null, identity: { notIn: there } }, data: { leftAt: now } })
    }
    catch (error) {
      // Une salle qui échoue n'empêche pas de regarder les autres. Service en panne : toutes échoueraient, une ligne suffit
      logSecurity('room_failed', { reason: error instanceof RoomsDown ? 'down' : 'error' })
      if (error instanceof RoomsDown) break
    }
  }
  if (removed) logSecurity('room_people_removed', { count: removed })
  return removed
}

export const purgeRoomEvents = (db: PrismaClient, now = new Date()) => db.roomEvent.deleteMany({ where: { at: { lt: new Date(now.getTime() - EVENTS_KEPT) } } })
