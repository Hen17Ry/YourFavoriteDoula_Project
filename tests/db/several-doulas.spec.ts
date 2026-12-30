import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { deliverAccountNotice } from '../../server/utils/account-notices'
import { deliverNotice } from '../../server/utils/call-notices'
import type { NewCall } from '../../server/utils/calls'
import { bookCall, cancelCall, findCallByToken, getCallMoveSlots, getOpenSlots, isUpcoming, listAllCalls, listCallCandidates, moveCall, reassignCall } from '../../server/utils/calls'
import { createCohort as openCohort, deleteCohort, updateCohort } from '../../server/utils/cohorts'
import type { CohortData } from '../../server/utils/cohorts'
import { disableDoula, listOrphans, readDeparture, reassignClient } from '../../server/utils/departure'
import type { Mail } from '../../server/utils/mail'
import { createSession, readSession } from '../../server/utils/sessions'
import { fromLocal } from '../../shared/utils/zones'
import { at, createCallDoula, createEnrollment, createMessage, createOffer, createPlan, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)
// Ce fichier passe seul : les doulas des autres ne servent plus, et chaque calcul les lirait toutes
beforeAll(() => db.doulaCalendar.updateMany({ data: { meetingUrl: null } }))

const DAY = 24 * 60 * 60_000
const now = new Date()
const paris = (days: number, hour: number) => new Date(fromLocal(new Date(now.getTime() + days * DAY).toISOString().slice(0, 10), hour * 60, 'Europe/Paris'))
const guest = (startsAt: Date, data: Partial<NewCall> = {}): NewCall => ({ id: randomUUID(), firstName: 'Nina', email: `${randomUUID()}@example.com`, channel: 'VIDEO', phone: null, timezone: 'Europe/Paris', userId: null, startsAt, ...data })
const book = async (doulaId: string, startsAt: Date, data: Partial<NewCall> = {}) => {
  const call = guest(startsAt, data)
  return { ...await bookCall(db, redis, doulaId, call, now), email: call.email }
}
const find = (email: string) => db.discoveryCall.findFirstOrThrow({ where: { email } })
/** Les doulas proposées à une heure, parmi celles de ce test seulement : les autres fichiers créent les leurs. */
async function offered(startsAt: Date, ...mine: string[]): Promise<string[]> {
  const { doulas, slots } = await getOpenSlots(db, redis, now)
  return (slots.find(({ at }) => at === startsAt.toISOString())?.doulas ?? []).map(index => doulas[index]!.id).filter(id => mine.includes(id))
}
const none = { calls: [], cohorts: [], clients: [] }

describe('réserver avec plusieurs doulas', () => {
  it('réunit les heures de toutes, et propose d\'abord celle qui a le moins d\'appels cette semaine-là', async () => {
    const a = await createCallDoula(), b = await createCallDoula()
    expect((await offered(paris(3, 9), a.id, b.id)).sort()).toEqual([a.id, b.id].sort())
    await book(a.id, paris(3, 11))
    expect(await offered(paris(3, 9), a.id, b.id)).toEqual([b.id, a.id])
    await book(b.id, paris(3, 11))
    await book(b.id, paris(3, 10))
    expect(await offered(paris(3, 9), a.id, b.id)).toEqual([a.id, b.id])
    // Prise chez l'une, l'heure reste ouverte chez l'autre
    expect(await offered(paris(3, 10), a.id, b.id)).toEqual([a.id])
    expect(await offered(paris(3, 11), a.id, b.id)).toEqual([])
  })

  it('deux mères, la même heure : deux doulas, deux appels ; une seule doula, un seul', async () => {
    const a = await createCallDoula(), b = await createCallDoula()
    const two = await Promise.all([book(a.id, paris(3, 9)), book(b.id, paris(3, 9))])
    expect(two.map(({ status }) => status)).toEqual(['booked', 'booked'])
    const one = await Promise.all([book(a.id, paris(4, 9)), book(a.id, paris(4, 9))])
    expect(one.map(({ status }) => status).sort()).toEqual(['booked', 'taken'])
  })

  it('la même adresse, au même moment chez deux doulas : un seul vrai appel, et la même réponse', async () => {
    const a = await createCallDoula(), b = await createCallDoula()
    const email = `${randomUUID()}@example.com`
    const results = await Promise.all([book(a.id, paris(3, 9), { email }), book(b.id, paris(4, 9), { email })])
    expect(results.map(({ status }) => status)).toEqual(['booked', 'booked'])
    expect(await db.discoveryCall.count({ where: { email } })).toBe(1)
    // Les deux heures ont disparu : rien ne dit laquelle est la vraie
    expect(await offered(paris(3, 9), a.id)).toEqual([])
    expect(await offered(paris(4, 9), b.id)).toEqual([])
  })

  it('une doula invitée, désactivée, sans installation ou sans lien n\'est jamais proposée ni réservable', async () => {
    const make = async (change: (id: string) => Promise<unknown>) => {
      const doula = await createCallDoula()
      await change(doula.id)
      expect(await offered(paris(3, 9), doula.id)).toEqual([])
      expect((await book(doula.id, paris(3, 9))).status).toBe('taken')
    }
    await make(id => db.user.update({ where: { id }, data: { staffStatus: 'INVITED' } }))
    await make(id => db.user.update({ where: { id }, data: { staffStatus: 'DISABLED' } }))
    await make(id => db.doulaCalendar.update({ where: { doulaId: id }, data: { readyAt: null } }))
    await make(id => db.doulaCalendar.update({ where: { doulaId: id }, data: { meetingUrl: null } }))
    expect((await book((await createUser()).id, paris(3, 9))).status).toBe('taken')
  })
})

describe('déplacer un appel', () => {
  it('garde la même doula, et refuse une autre tant que la sienne a de la place', async () => {
    const a = await createCallDoula(), b = await createCallDoula()
    const call = await find((await book(a.id, paris(3, 9))).email)
    const move = await getCallMoveSlots(db, redis, call, now)
    expect(move.other).toBe(false)
    expect(move.doulas).toEqual([{ id: a.id, firstName: 'Test' }])
    expect((await moveCall(db, redis, call, paris(4, 9), now, b.id)).status).toBe('taken')
    expect((await moveCall(db, redis, call, paris(4, 9), now)).status).toBe('moved')
    expect(await find(call.email)).toMatchObject({ doulaId: a.id })
  })

  it('propose une autre doula seulement quand la sienne n\'a plus de place, et prévient les trois', async () => {
    const a = await createCallDoula(), b = await createCallDoula()
    const call = await find((await book(a.id, paris(3, 9))).email)
    await db.availabilityHours.deleteMany({ where: { doulaId: a.id } })
    const move = await getCallMoveSlots(db, redis, call, now)
    expect(move.other).toBe(true)
    expect(move.doulas.map(({ id }) => id)).not.toContain(a.id)
    expect((await moveCall(db, redis, call, paris(4, 9), now, b.id)).status).toBe('moved')
    expect(await find(call.email)).toMatchObject({ doulaId: b.id, startsAt: paris(4, 9) })
    const waiting = await db.callNotice.findMany({ where: { callId: call.id, cancelledAt: null }, orderBy: { id: 'asc' }, select: { kind: true, party: true, doulaId: true } })
    expect(waiting).toEqual(expect.arrayContaining([
      { kind: 'MOVED', party: 'GUEST', doulaId: null }, { kind: 'BOOKED', party: 'DOULA', doulaId: b.id }, { kind: 'HANDED_OVER', party: 'DOULA', doulaId: a.id },
    ]))
    expect(waiting.filter(({ kind, doulaId }) => kind.endsWith('BEFORE') && doulaId === a.id)).toEqual([])
  })
})

describe('changer la doula d\'un appel', () => {
  it('refuse un conflit, et confie l\'appel à une doula libre avec le bon message à chacune', async () => {
    const admin = await createUser('ADMIN')
    const a = await createCallDoula(), b = await createCallDoula(), c = await createCallDoula()
    const call = await find((await book(a.id, paris(3, 9))).email)
    await book(b.id, paris(3, 9))
    const options = await listCallCandidates(db, call, now)
    const fit = (id: string) => options.find(option => option.id === id)?.fit
    expect([fit(a.id), fit(b.id), fit(c.id)]).toEqual([undefined, 'busy', 'free'])

    expect(await reassignCall(db, admin.id, call.id, b.id, now)).toBe('taken')
    expect(await reassignCall(db, admin.id, call.id, (await createUser('DOULA')).id, now)).toBe('taken')
    expect(await reassignCall(db, admin.id, randomUUID(), c.id, now)).toBe('unknown')
    expect(await reassignCall(db, admin.id, call.id, c.id, now)).toBe('done')

    const mails: Mail[] = []
    for (const { id } of await db.callNotice.findMany({ where: { callId: call.id, sentAt: null, cancelledAt: null, sendAt: { lte: now } } })) {
      await deliverNotice(db, id, async mail => void mails.push(mail), 'https://site.example', now)
    }
    const to = (email: string) => mails.filter(mail => mail.to === email).map(({ subject }) => subject)
    expect(to(call.email)).toEqual([expect.stringMatching(/^Votre appel est maintenu/)])
    expect(to(a.email)).toEqual([expect.stringMatching(/^Cet appel n’est plus dans votre agenda/)])
    expect(to(c.email)).toEqual([expect.stringMatching(/^Nouvel appel/)])
    // Le lien personnel de la mère ouvre toujours son appel
    const token = mails.find(mail => mail.to === call.email)!.text.match(/#([\w-]{43})/)![1]!
    expect(await findCallByToken(db, token)).toMatchObject({ id: call.id, doulaId: c.id })
    expect(await db.adminEvent.findFirst({ where: { targetId: call.id } })).toMatchObject({ action: 'call_reassigned', details: { doulaId: c.id, startsAt: call.startsAt.toISOString() } })
  })

  it('deux appels confiés au même moment à la même doula, à la même heure : un seul passe', async () => {
    const admin = await createUser('ADMIN')
    const a = await createCallDoula(), b = await createCallDoula(), c = await createCallDoula()
    const calls = [await find((await book(a.id, paris(3, 9))).email), await find((await book(b.id, paris(3, 9))).email)]
    const results = await Promise.all(calls.map(({ id }) => reassignCall(db, admin.id, id, c.id, now)))
    expect(results.sort()).toEqual(['done', 'taken'])
  })

  it('la liste de l\'administrateur ne contient ni e-mail, ni numéro ; son annulation prévient la mère et la doula', async () => {
    const admin = await createUser('ADMIN')
    const a = await createCallDoula()
    const call = await find((await book(a.id, paris(3, 9), { channel: 'PHONE', phone: '+33612345678' })).email)
    const list = await listAllCalls(db, { period: 'upcoming', doulaId: a.id, page: 1 }, now)
    expect(list.calls).toHaveLength(1)
    expect(JSON.stringify(list)).not.toMatch(/@|33612345678/)
    expect(await cancelCall(db, call, { adminId: admin.id })).toBe(true)
    expect(isUpcoming(await find(call.email))).toBe(false)
    const parties = await db.callNotice.findMany({ where: { callId: call.id, kind: 'CANCELLED' }, select: { party: true } })
    expect(parties.map(({ party }) => party).sort()).toEqual(['DOULA', 'GUEST'])
  })
})

const sixSessions = (day: number, hour = 9) => Array.from({ length: 6 }, (_, i) => ({ startsAt: paris(day + i * 7, hour), endsAt: paris(day + i * 7, hour + 1.5) }))
async function group(doulaId: string, day = 3) {
  const offer = await createOffer('GROUP')
  const data: CohortData = { name: 'Groupe', offerId: offer.id, doulaId, capacity: 10, meetingUrl: 'https://visio.example.com/groupe', status: 'OPEN' }
  return { data, admin: await createUser('ADMIN'), sessions: sixSessions(day) }
}
const enroll = async (cohort: { id: string, doulaId: string, offerId: string }) => {
  const mother = await createUser()
  return { mother, enrollment: await db.enrollment.create({ data: { userId: mother.id, offerId: cohort.offerId, cohortId: cohort.id, doulaId: cohort.doulaId, startsAt: now, endsAt: at(9000) } }) }
}

describe('groupes', () => {
  it('ses six séances bloquent aussitôt l\'agenda, et un conflit dit quelle séance', async () => {
    const doula = await createCallDoula()
    const { admin, data, sessions } = await group(doula.id)
    await book(doula.id, paris(10, 9))
    expect(await openCohort(db, admin.id, data, sessions, now)).toEqual({ status: 'taken', session: 1 })
    expect(await db.cohort.count({ where: { doulaId: doula.id } })).toBe(0)

    const created = await openCohort(db, admin.id, data, sixSessions(4), now)
    expect(created.status).toBe('done')
    expect(await offered(paris(4, 9), doula.id)).toEqual([])
    expect((await book(doula.id, paris(4, 9))).status).toBe('taken')
    expect(await deleteCohort(db, admin.id, (created as { id: string }).id)).toBe('done')
    expect(await offered(paris(4, 9), doula.id)).toEqual([doula.id])
  })

  it('garde les heures et les places dès qu\'une personne est inscrite, et change de doula avec ses clientes', async () => {
    const a = await createCallDoula(), b = await createCallDoula()
    const { admin, data, sessions } = await group(a.id)
    const { id } = await openCohort(db, admin.id, data, sessions, now) as { id: string }
    const { mother, enrollment } = await enroll({ ...data, id })
    expect(await updateCohort(db, admin.id, id, data, sixSessions(5), now)).toEqual({ status: 'enrolled' })
    expect(await deleteCohort(db, admin.id, id)).toBe('enrolled')

    const { email } = await book(b.id, paris(10, 10))
    expect(await updateCohort(db, admin.id, id, { ...data, doulaId: b.id }, null, now)).toEqual({ status: 'taken', session: 1 })
    await cancelCall(db, await find(email), 'DOULA')
    expect((await updateCohort(db, admin.id, id, { ...data, doulaId: b.id }, null, now)).status).toBe('done')
    expect(await db.enrollment.findUnique({ where: { id: enrollment.id } })).toMatchObject({ doulaId: b.id })
    expect((await db.cohortSession.findMany({ where: { cohortId: id } })).map(({ meetingUrl }) => meetingUrl)).toEqual(Array(6).fill('https://visio.example.com/appel'))

    const [notice] = await db.accountNotice.findMany({ where: { userId: mother.id } })
    const mails: Mail[] = []
    const send = async (mail: Mail) => void mails.push(mail)
    expect(await deliverAccountNotice(db, notice!.id, send, 'https://site.example')).toBe('sent')
    expect(await deliverAccountNotice(db, notice!.id, send, 'https://site.example')).toBe('skipped')
    expect(mails).toHaveLength(1)
    expect(mails[0]!.subject).not.toMatch(/doula|grossesse|bébé/i)
  })
})

describe('arrêter l\'accès d\'une doula', () => {
  async function busyDoula() {
    const admin = await createUser('ADMIN')
    const a = await createCallDoula(), b = await createCallDoula(), c = await createCallDoula()
    const calls = [await find((await book(a.id, paris(3, 9))).email), await find((await book(a.id, paris(4, 11))).email)]
    const { data, sessions } = await group(a.id, 5)
    const { id: cohortId } = await openCohort(db, admin.id, data, sessions, now) as { id: string }
    const member = await enroll({ ...data, id: cohortId })
    const mother = await createUser()
    const offer = await createOffer()
    const client = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: a.id, includedAppointments: 5, startsAt: now, endsAt: at(9000) } })
    const appointment = await db.appointment.create({ data: { enrollmentId: client.id, doulaId: a.id, startsAt: paris(6, 9), endsAt: paris(6, 10) } })
    await createMessage({ motherId: mother.id, doulaId: a.id, senderId: mother.id, text: 'Secret' })
    const plan = await createPlan(mother.id)
    await db.notebookShare.create({ data: { motherId: mother.id, doulaId: a.id, enrollmentId: client.id, planId: plan.id, grantedAt: now } })
    return { admin, a, b, c, calls, cohortId, member, mother, client, appointment }
  }

  it('confie tout en une fois : appels, groupe, cliente et rendez-vous ; ni messages, ni plans', async () => {
    const { admin, a, b, c, calls, cohortId, member, mother, client, appointment } = await busyDoula()
    const session = await createSession(redis, { userId: a.id, role: 'DOULA', stage: 'full', device: 'other' })
    const list = (await readDeparture(db, a.id, now))!
    expect(list.calls.map(({ id }) => id)).toEqual(calls.map(({ id }) => id))
    expect(list.cohorts).toMatchObject([{ id: cohortId, enrolled: 1 }])
    expect(list.clients).toMatchObject([{ id: client.id, appointments: 1 }])

    const choices = { calls: [{ id: calls[0]!.id, to: b.id }, { id: calls[1]!.id, to: null }], cohorts: [{ id: cohortId, to: c.id }], clients: [{ id: client.id, to: b.id }] }
    expect(await disableDoula(db, redis, admin.id, a.id, choices, now)).toBe('done')
    expect(await readSession(redis, session.token)).toBeNull()
    expect(await db.user.findUnique({ where: { id: a.id } })).toMatchObject({ staffStatus: 'DISABLED' })
    expect(await db.discoveryCall.findUnique({ where: { id: calls[0]!.id } })).toMatchObject({ doulaId: b.id, status: 'BOOKED' })
    expect(await db.discoveryCall.findUnique({ where: { id: calls[1]!.id } })).toMatchObject({ doulaId: a.id, status: 'CANCELLED' })
    expect(await db.enrollment.findUnique({ where: { id: member.enrollment.id } })).toMatchObject({ doulaId: c.id })
    expect(await db.appointment.findUnique({ where: { id: appointment.id } })).toMatchObject({ doulaId: b.id })
    // L'échange reste avec l'ancienne doula. Le partage du carnet s'arrête : la nouvelle ne lit rien
    expect(await db.message.findMany({ where: { motherId: mother.id } })).toMatchObject([{ doulaId: a.id }])
    expect(await db.notebookShare.findMany({ where: { motherId: mother.id } })).toMatchObject([{ doulaId: a.id, withdrawnAt: expect.any(Date) }])
    expect(await db.accountNotice.count({ where: { userId: { in: [mother.id, member.mother.id] }, kind: 'DOULA_CHANGED' } })).toBe(2)

    // L'ancienne doula ne reçoit plus aucun message d'appel, la mère reçoit le sien
    const mails: Mail[] = []
    for (const { id } of await db.callNotice.findMany({ where: { callId: { in: calls.map(call => call.id) }, sentAt: null, cancelledAt: null, sendAt: { lte: now } } })) {
      await deliverNotice(db, id, async mail => void mails.push(mail), 'https://site.example', now)
    }
    expect(mails.map(({ to }) => to).sort()).toEqual([b.email, calls[0]!.email, calls[1]!.email].sort())
    expect((await db.adminEvent.findFirst({ where: { targetId: a.id } }))!.details).toEqual({ calls: 1, cancelled: 1, cohorts: 1, clients: 1 })
  })

  it('un conflit ou une liste qui a changé : rien ne bouge, l\'accès compris', async () => {
    const { admin, a, b, c, calls, cohortId, client } = await busyDoula()
    const choices = { calls: calls.map(({ id }) => ({ id, to: b.id as string | null })), cohorts: [{ id: cohortId, to: c.id }], clients: [{ id: client.id, to: c.id }] }
    await book(b.id, paris(4, 11))
    expect(await disableDoula(db, redis, admin.id, a.id, choices, now)).toBe('taken')
    expect(await disableDoula(db, redis, admin.id, a.id, { ...choices, calls: choices.calls.slice(1) }, now)).toBe('changed')
    expect(await disableDoula(db, redis, admin.id, a.id, { ...choices, calls: choices.calls.map(call => ({ ...call, to: a.id })) }, now)).toBe('taken')
    expect(await db.user.findUnique({ where: { id: a.id } })).toMatchObject({ staffStatus: 'ACTIVE' })
    expect(await db.discoveryCall.count({ where: { doulaId: a.id, status: 'BOOKED' } })).toBe(2)
  })

  it('une réservation au même moment : soit elle compte, soit elle est refusée, jamais un appel sans doula', async () => {
    const admin = await createUser('ADMIN')
    for (let round = 0; round < 5; round++) {
      const doula = await createCallDoula()
      const [stopped, booked] = await Promise.all([disableDoula(db, redis, admin.id, doula.id, none, now), book(doula.id, paris(3, 9))])
      expect([stopped, booked.status]).toEqual(stopped === 'done' ? ['done', 'taken'] : ['changed', 'booked'])
    }
  })

  it('« plus tard » : la cliente et le groupe attendent, puis se confient', async () => {
    const { admin, a, b, calls, cohortId, client, appointment } = await busyDoula()
    const choices = { calls: calls.map(({ id }) => ({ id, to: null })), cohorts: [{ id: cohortId, to: null }], clients: [{ id: client.id, to: null }] }
    expect(await disableDoula(db, redis, admin.id, a.id, choices, now)).toBe('done')
    const waiting = await listOrphans(db, now)
    expect(waiting.clients.map(({ id }) => id)).toContain(client.id)
    expect(waiting.cohorts.map(({ id }) => id)).toContain(cohortId)
    expect(await reassignClient(db, redis, admin.id, client.id, a.id, [{ id: appointment.id, to: 'keep' }], now)).toBe('taken')
    expect(await reassignClient(db, redis, admin.id, client.id, b.id, [{ id: appointment.id, to: 'keep' }], now)).toBe('done')
    expect((await listOrphans(db, now)).clients.map(({ id }) => id)).not.toContain(client.id)
  })

  it('ne s\'applique ni à une mère, ni à un administrateur, ni deux fois', async () => {
    const admin = await createUser('ADMIN')
    for (const id of [(await createUser()).id, (await createUser('ADMIN')).id, randomUUID()]) expect(await disableDoula(db, redis, admin.id, id, none, now)).toBe('unknown')
    const { id } = await createCallDoula()
    expect(await disableDoula(db, redis, admin.id, id, none, now)).toBe('done')
    expect(await disableDoula(db, redis, admin.id, id, none, now)).toBe('unknown')
  })

  it('une cliente sans rendez-vous à venir suit sa doula sans conflit', async () => {
    const { doula, enrollment } = await createEnrollment()
    const b = await createCallDoula()
    expect((await readDeparture(db, doula.id, now))!.clients[0]!.options.find(({ id }) => id === b.id)).toMatchObject({ fit: 'free' })
    expect(await reassignClient(db, redis, doula.id, enrollment.id, b.id, [], now)).toBe('done')
  })
})
