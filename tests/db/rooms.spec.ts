import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { buildExport } from '../../server/utils/export'
import { eraseNotebook } from '../../server/utils/notebook'
import { pauseJourney } from '../../server/utils/pause'
import { RoomsDown } from '../../server/utils/rooms/provider'
import type { RoomProvider, Seat } from '../../server/utils/rooms/provider'
import { addQuestion, changeQuestion, removeQuestion } from '../../server/utils/rooms/questions'
import { applyRoomEvent, endRoom, enterRoom, excludeGuest, muteGuest, purgeRoomEvents, sweepRooms } from '../../server/utils/rooms/rooms'
import { findMeeting } from '../../server/utils/rooms/seats'
import { readRoomPage } from '../../server/utils/rooms/view'
import { createCallDoula, createUser, db, disconnect, giveProgram, redis } from './factories'
import { grantNotebook } from './rooms'

/** Le service que la suppression d'un compte appelle elle-même. */
const site = vi.hoisted(() => ({ rooms: null as unknown }))
vi.mock('../../server/utils/rooms', () => ({ hasRooms: () => site.rooms !== null, useRooms: () => site.rooms }))

afterAll(disconnect)
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE
/** Une minute entière, ni passée ni proche d'un changement de date. */
const start = new Date(Math.ceil((Date.now() + 40 * DAY) / MINUTE) * MINUTE)
const at = (minutes: number) => new Date(start.getTime() + minutes * MINUTE)

/** Le service vidéo, en mémoire : ce que l'application lui demande, et rien d'autre. */
function fakeRooms() {
  const people = new Map<string, Set<string>>(), seats: Seat[] = [], calls: string[] = []
  let isDown = false
  const ask = <T>(answer: T) => isDown ? Promise.reject(new RoomsDown()) : Promise.resolve(answer)
  const rooms: RoomProvider = {
    publicUrl: 'ws://test', isLocal: true,
    open: async (room) => {
      await ask(null)
      if (!people.has(room)) people.set(room, new Set())
    },
    makeToken: async (seat) => {
      people.get(seat.room)!.add(seat.identity)
      return `jeton-${seats.push(seat)}`
    },
    listPeople: async room => ask(people.has(room) ? [...people.get(room)!].map(identity => ({ identity, mic: { id: 'micro', isMuted: false } })) : null),
    remove: async (room, identity) => {
      await ask(null)
      people.get(room)?.delete(identity)
    },
    mute: async (_, { identity }) => void calls.push(await ask(`mute ${identity}`)),
    close: async room => void people.delete(await ask(room)),
    verifyEvent: async () => null, check: async () => void await ask(null),
  }
  const setDown = (value: boolean) => () => void (isDown = value)
  return { rooms, people, seats, calls, stop: setDown(true), start: setDown(false) }
}
const mum = (userId: string) => ({ userId, role: 'MOTHER' as const }), host = (userId: string) => ({ userId, role: 'DOULA' as const })

async function solo() {
  const doula = await createCallDoula(), mother = await createUser()
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents: 100, includedAppointments: 5 } })
  const access = await db.enrollment.create({ data: { userId: mother.id, doulaId: doula.id, offerId: offer.id, startsAt: at(-DAY / MINUTE), endsAt: at(60 * DAY / MINUTE), includedAppointments: 5 } })
  const { id } = await db.appointment.create({ data: { enrollmentId: access.id, doulaId: doula.id, startsAt: start, endsAt: at(90) } })
  return { doula, mother, access, id, fake: fakeRooms() }
}
async function call() {
  const doula = await createCallDoula(), mother = await createUser()
  const { id } = await db.discoveryCall.create({ data: { doulaId: doula.id, userId: mother.id, firstName: 'Nina', email: mother.email, timezone: 'Europe/Paris', startsAt: start, endsAt: at(20) } })
  return { doula, mother, id, fake: fakeRooms() }
}

describe('entrer', () => {
  it('dix minutes avant, jusqu\'à trente minutes après, à la milliseconde', async () => {
    const { doula, id, fake } = await solo()
    const enter = async (ms: number) => (await enterRoom(db, fake.rooms, host(doula.id), id, new Date(start.getTime() + ms))).status
    expect(await enter(-10 * MINUTE - 1)).toBe('closed')
    expect(await enter(-10 * MINUTE)).toBe('ready')
    expect(await enter(120 * MINUTE - 1)).toBe('ready')
    expect(await enter(120 * MINUTE)).toBe('closed')
  })

  it('la mère attend sans jeton tant que sa doula n\'est pas là, puis entre ; un nom de salle au hasard', async () => {
    const { doula, mother, id, fake } = await solo()
    expect(await enterRoom(db, fake.rooms, mum(mother.id), id, at(-5))).toEqual({ status: 'waiting' })
    expect(fake.seats).toEqual([])
    expect((await enterRoom(db, fake.rooms, host(doula.id), id, at(-4))).status).toBe('ready')
    expect((await enterRoom(db, fake.rooms, mum(mother.id), id, at(-3))).status).toBe('ready')
    const [first, second] = fake.seats
    expect([first!.isDoula, second!.isDoula, second!.firstName]).toEqual([true, false, mother.firstName])
    expect(first!.room).toMatch(/^[\w-]{32}$/)
    expect(first!.identity).not.toBe(second!.identity)
    for (const text of [id, mother.id, doula.id, mother.firstName]) expect(JSON.stringify([first!.room, second!.identity])).not.toContain(text)
    // Elle revient : la même place, pas une seconde
    await enterRoom(db, fake.rooms, mum(mother.id), id, at(1))
    expect(fake.seats[2]!.identity).toBe(second!.identity)
    // La doula est partie : plus de nouvelle entrée
    fake.people.get(first!.room)!.delete(first!.identity)
    expect(await enterRoom(db, fake.rooms, mum(mother.id), id, at(2))).toEqual({ status: 'waiting' })
  })

  it('service en panne avant l\'arrivée de la doula : la mère le sait, elle n\'attend pas pour rien', async () => {
    const { mother, id, fake } = await solo()
    fake.stop()
    await expect(enterRoom(db, fake.rooms, mum(mother.id), id, start)).rejects.toThrow(RoomsDown)
  })

  it('une autre mère, une autre doula, l\'administrateur et la relectrice : la salle n\'existe pas', async () => {
    const { id, doula, mother, fake } = await solo(), other = await call()
    const admin = await createUser('ADMIN')
    for (const who of [mum(other.mother.id), host(other.doula.id), mum(admin.id), host(admin.id), mum(doula.id), host(mother.id)]) {
      expect(await enterRoom(db, fake.rooms, who, id, start)).toEqual({ status: 'unknown' })
      expect(await readRoomPage(db, who, id, start)).toBeNull()
    }
    expect(await db.room.count({ where: { appointmentId: id } })).toBe(0)
  })

  it('appel par téléphone, annulé, accès suspendu ou fini, doula arrêtée : fermé', async () => {
    const phone = await call()
    await db.discoveryCall.update({ where: { id: phone.id }, data: { channel: 'PHONE', phone: '+33612345678' } })
    expect((await enterRoom(db, phone.fake.rooms, mum(phone.mother.id), phone.id, start)).status).toBe('closed')
    const { id, doula, mother, access, fake } = await solo()
    const both = async () => [(await enterRoom(db, fake.rooms, host(doula.id), id, start)).status, (await enterRoom(db, fake.rooms, mum(mother.id), id, start)).status]
    expect(await both()).toEqual(['ready', 'ready'])
    await db.enrollment.update({ where: { id: access.id }, data: { status: 'SUSPENDED' } })
    expect((await both())[1]).toBe('unknown')
    await db.enrollment.update({ where: { id: access.id }, data: { status: 'ACTIVE' } })
    await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'DISABLED' } })
    expect(await both()).toEqual(['unknown', 'unknown'])
    await db.user.update({ where: { id: doula.id }, data: { staffStatus: 'ACTIVE' } })
    await db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } })
    expect(await both()).toEqual(['closed', 'closed'])
  })

  it('un appel pris avant la création du compte est à elle par son adresse confirmée, et à elle seule', async () => {
    const { id, mother, doula, fake } = await call(), other = await createUser()
    await db.discoveryCall.update({ where: { id }, data: { userId: null } })
    await enterRoom(db, fake.rooms, host(doula.id), id, start)
    expect((await enterRoom(db, fake.rooms, mum(mother.id), id, start)).status).toBe('ready')
    expect((await enterRoom(db, fake.rooms, mum(other.id), id, start)).status).toBe('unknown')
    expect((await findMeeting(db, host(doula.id), id, start))!.mothers.map(({ id }) => id)).toEqual([mother.id])
  })
})

describe('pendant l\'appel', () => {
  async function inside() {
    const all = await solo()
    await enterRoom(db, all.fake.rooms, host(all.doula.id), all.id, start)
    await enterRoom(db, all.fake.rooms, mum(all.mother.id), all.id, start)
    const [doula, mother] = all.fake.seats
    return { ...all, room: doula!.room, doulaIn: doula!.identity, motherIn: mother!.identity }
  }
  /** Les salles des autres tests de ce fichier ne sont pas dans ce faux service : seule la nôtre compte. */
  const there = ({ fake, room }: Awaited<ReturnType<typeof inside>>) => [...fake.people.get(room) ?? []]

  it('rien n\'a changé : personne ne sort', async () => {
    const it = await inside()
    await sweepRooms(db, it.fake.rooms, at(5))
    expect(there(it)).toEqual([it.doulaIn, it.motherIn])
  })
  it('rendez-vous annulé ou déplacé : tout le monde sort et la salle ferme', async () => {
    for (const data of [{ status: 'CANCELLED' as const }, { startsAt: at(3000), endsAt: at(3090) }]) {
      const it = await inside()
      await db.appointment.update({ where: { id: it.id }, data })
      await sweepRooms(db, it.fake.rooms, at(5))
      expect(there(it)).toEqual([])
      expect((await db.room.findFirstOrThrow({ where: { appointmentId: it.id } })).endedAt).not.toBeNull()
    }
  })
  it('accès retiré : elle sort, la doula reste ; doula arrêtée : la salle ferme', async () => {
    const it = await inside()
    await db.enrollment.update({ where: { id: it.access.id }, data: { status: 'SUSPENDED' } })
    await sweepRooms(db, it.fake.rooms, at(5))
    expect(there(it)).toEqual([it.doulaIn])
    await db.user.update({ where: { id: it.doula.id }, data: { staffStatus: 'DISABLED' } })
    await sweepRooms(db, it.fake.rooms, at(5))
    expect(there(it)).toEqual([])
  })
  it('compte supprimé pendant l\'appel : la salle ferme aussitôt, même si le service est en panne', async () => {
    const it = await inside()
    site.rooms = it.fake.rooms
    await deleteAccount(db, redis, it.mother.id)
    expect(there(it)).toEqual([])
    const down = await inside()
    down.fake.stop()
    site.rooms = down.fake.rooms
    await deleteAccount(db, redis, down.mother.id)
    site.rooms = null
    expect(await db.user.findFirst({ where: { id: down.mother.id } })).toBeNull()
    expect(await db.roomMember.count({ where: { userId: it.mother.id } })).toBe(0)
  })
  it('une personne inconnue dans la salle est sortie', async () => {
    const it = await inside()
    it.fake.people.get(it.room)!.add('intruse')
    await sweepRooms(db, it.fake.rooms, at(5))
    expect(there(it)).toEqual([it.doulaIn, it.motherIn])
  })
  it('service vidéo en panne : rien n\'est changé, et tout reprend ensuite', async () => {
    const it = await inside()
    it.fake.stop()
    await db.appointment.update({ where: { id: it.id }, data: { status: 'CANCELLED' } })
    expect(await sweepRooms(db, it.fake.rooms, at(5))).toBe(0)
    expect((await db.room.findFirstOrThrow({ where: { appointmentId: it.id } })).endedAt).toBeNull()
    it.fake.start()
    await sweepRooms(db, it.fake.rooms, at(6))
    expect(there(it)).toEqual([])
  })
  it('la doula coupe un micro et fait sortir une mère de sa salle, jamais d\'une autre, jamais elle-même', async () => {
    const it = await inside(), other = await inside(), { rooms, calls } = it.fake
    expect(await muteGuest(db, rooms, it.doula.id, it.id, it.motherIn, start)).toBe(true)
    expect(calls).toEqual([`mute ${it.motherIn}`])
    expect(await muteGuest(db, rooms, other.doula.id, it.id, it.motherIn, start)).toBe(false)
    expect(await muteGuest(db, rooms, it.doula.id, it.id, other.motherIn, start)).toBe(false)
    expect(await excludeGuest(db, rooms, it.doula.id, it.id, it.doulaIn, true, start)).toBe(false)
    expect(await endRoom(db, rooms, it.mother.id, it.id, start)).toBe(false)
    expect(await excludeGuest(db, rooms, it.doula.id, it.id, it.motherIn, true, start)).toBe(true)
    expect(there(it)).toEqual([it.doulaIn])
    expect((await enterRoom(db, rooms, mum(it.mother.id), it.id, start)).status).toBe('excluded')
    expect(await excludeGuest(db, rooms, it.doula.id, it.id, it.motherIn, false, start)).toBe(true)
    expect((await enterRoom(db, rooms, mum(it.mother.id), it.id, start)).status).toBe('ready')
  })
  it('« Terminer » ferme pour toutes, ne conclut rien, et la doula peut rouvrir', async () => {
    const it = await call(), { rooms } = it.fake
    await enterRoom(db, rooms, host(it.doula.id), it.id, start)
    expect(await endRoom(db, rooms, it.doula.id, it.id, at(3))).toBe(true)
    expect((await enterRoom(db, rooms, mum(it.mother.id), it.id, at(4))).status).toBe('closed')
    expect((await readRoomPage(db, mum(it.mother.id), it.id, at(4)))!.state).toBe('over')
    expect(await db.discoveryCall.findUniqueOrThrow({ where: { id: it.id } })).toMatchObject({ status: 'BOOKED', notSuitableAt: null })
    expect(await db.proposal.count({ where: { callId: it.id } })).toBe(0)
    expect((await enterRoom(db, rooms, host(it.doula.id), it.id, at(5))).status).toBe('ready')
    expect((await enterRoom(db, rooms, mum(it.mother.id), it.id, at(5))).status).toBe('ready')
  })
  it('terminé, puis déplacé à un autre jour : la mère peut de nouveau attendre', async () => {
    const it = await solo(), { rooms } = it.fake
    await enterRoom(db, rooms, host(it.doula.id), it.id, start)
    await endRoom(db, rooms, it.doula.id, it.id, at(3))
    await db.appointment.update({ where: { id: it.id }, data: { startsAt: at(3000), endsAt: at(3090) } })
    expect((await enterRoom(db, rooms, mum(it.mother.id), it.id, at(2995))).status).toBe('waiting')
    expect((await readRoomPage(db, mum(it.mother.id), it.id, at(2995)))!.state).toBe('open')
  })
})

describe('les annonces du service vidéo', () => {
  it('une seule fois, dans le désordre, et rien pour une salle inconnue', async () => {
    const { doula, mother, id, fake } = await solo()
    await enterRoom(db, fake.rooms, host(doula.id), id, start)
    await enterRoom(db, fake.rooms, mum(mother.id), id, start)
    const [d, m] = fake.seats, say = (type: 'joined' | 'left', identity: string, minutes: number, eventId = randomUUID()) => applyRoomEvent(db, { id: eventId, type, room: d!.room, identity, at: at(minutes) })
    const read = () => db.room.findFirstOrThrow({ where: { appointmentId: id }, include: { members: true } })
    await say('joined', d!.identity, -5)
    expect((await read()).startedAt).toBeNull()
    const once = randomUUID()
    expect(await Promise.all([1, 2, 3].map(() => say('joined', m!.identity, 0, once)))).toEqual(expect.arrayContaining(['done', 'already', 'already']))
    expect((await read()).startedAt).toEqual(at(0))
    await say('left', m!.identity, 30)
    // L'arrivée d'avant, reçue en retard, n'efface pas ce départ
    await say('joined', m!.identity, 10)
    expect((await read()).members.find(({ userId }) => userId === mother.id)).toMatchObject({ joinedAt: at(0), leftAt: at(30) })
    await say('joined', m!.identity, 35)
    expect((await read()).members.find(({ userId }) => userId === mother.id)).toMatchObject({ joinedAt: at(0), leftAt: null })
    expect(await applyRoomEvent(db, { id: randomUUID(), type: 'joined', room: 'inconnue', identity: m!.identity, at: start })).toBe('unknown')
    expect((await db.roomEvent.count({ where: { room: { appointmentId: id } } }))).toBe(5)
    await purgeRoomEvents(db, at(31 * DAY / MINUTE + 60))
    expect((await db.roomEvent.count({ where: { room: { appointmentId: id } } }))).toBe(0)
  })
})

describe('en groupe', () => {
  it('chaque mère du groupe, prénoms seulement ; ni celle en pause, ni celle d\'un autre groupe', async () => {
    const a = await createUser(), { cohort, doulaId } = await giveProgram(a.id, { type: 'GROUP' }), session = (await db.cohortSession.findFirstOrThrow({ where: { cohortId: cohort!.id }, orderBy: { startsAt: 'desc' } }))
    const other = await createUser()
    await giveProgram(other.id, { type: 'GROUP' })
    const fake = fakeRooms(), time = session.startsAt
    expect((await enterRoom(db, fake.rooms, host(doulaId), session.id, time)).status).toBe('ready')
    expect((await enterRoom(db, fake.rooms, mum(a.id), session.id, time)).status).toBe('ready')
    expect((await enterRoom(db, fake.rooms, mum(other.id), session.id, time)).status).toBe('unknown')
    // Une mère ne lit jamais la liste des autres
    expect(await readRoomPage(db, mum(a.id), session.id, time)).toMatchObject({ guests: [], shared: [], out: [], after: null })
    expect((await readRoomPage(db, host(doulaId), session.id, time))!.guests).toEqual([a.firstName])
    await pauseJourney(db, a.id, false)
    expect((await enterRoom(db, fake.rooms, mum(a.id), session.id, time)).status).toBe('unknown')
    await sweepRooms(db, fake.rooms, time)
    expect(fake.people.get(fake.seats[0]!.room)!.size).toBe(1)
  })
})

describe('les questions préparées', () => {
  it('chiffrées, à elle seule, montrées une par une ; accord retiré : effacées', async () => {
    const { doula, mother, id } = await solo(), other = await solo(), before = at(-3000)
    const add = (text: string, isShared: boolean) => addQuestion(db, mother.id, { id, text, isShared }, before)
    expect((await add('QUESTION-SECRETE', false)).status).toBe('consent')
    await grantNotebook(mother.id)
    const [secret, shown] = [await add('QUESTION-SECRETE', false), await add('QUESTION-MONTREE', true)]
    if (secret.status !== 'done' || shown.status !== 'done') throw new Error('non ajoutée')
    expect(JSON.stringify(await db.callQuestion.findMany({ where: { userId: mother.id } }))).not.toContain('QUESTION')
    const seen = async () => (await readRoomPage(db, host(doula.id), id, before))!.shared.map(({ text }) => text)
    expect(await seen()).toEqual(['QUESTION-MONTREE'])
    expect(await changeQuestion(db, mother.id, secret.question.id, { isShared: true })).toBe(true)
    expect(await seen()).toEqual(['QUESTION-SECRETE', 'QUESTION-MONTREE'])
    // Une autre mère ne change ni n'efface rien, une autre doula ne lit rien
    expect(await changeQuestion(db, other.mother.id, secret.question.id, { isShared: false })).toBe(false)
    expect(await removeQuestion(db, other.mother.id, secret.question.id)).toBe(false)
    expect(await readRoomPage(db, host(other.doula.id), id, before)).toBeNull()
    expect(JSON.stringify(await buildExport(db, mother.id, []))).toContain('QUESTION-SECRETE')
    expect(await removeQuestion(db, mother.id, shown.question.id)).toBe(true)
    await eraseNotebook(db, mother.id)
    expect(await db.callQuestion.count({ where: { userId: mother.id } })).toBe(0)
  })
})

describe('le lien de secours', () => {
  it('seulement si l\'administrateur l\'a activé, et seulement à l\'heure', async () => {
    const { doula, mother, id } = await solo()
    const read = async (time: Date) => (await Promise.all([mum(mother.id), host(doula.id)].map(who => readRoomPage(db, who, id, time)))).map(page => page!.backupUrl)
    const before = await db.setting.findFirst({ select: { backupLinkEnabledAt: true } })
    const set = (backupLinkEnabledAt: Date | null) => db.setting.upsert({ where: { id: 1 }, create: { id: 1, backupLinkEnabledAt }, update: { backupLinkEnabledAt } })
    await set(null)
    expect(await read(start)).toEqual([null, null])
    await set(new Date())
    expect(await read(start)).toEqual(Array(2).fill('https://visio.example.com/appel'))
    expect(await read(at(-11))).toEqual([null, null])
    await set(before?.backupLinkEnabledAt ?? null)
  })
})
