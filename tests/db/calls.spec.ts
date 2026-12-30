import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { changeEmail } from '../../server/utils/account'
import { deleteAccount } from '../../server/utils/accounts'
import { addException, readCalendar, saveHours, saveSettings } from '../../server/utils/calendar'
import { bookCall, cancelCall, findOwnCall, getCallMoveSlots, getPublicSlots, holdCall, listConflicts, markCall, MAX_NEW_CALLS, moveCall } from '../../server/utils/calls'
import type { NewCall } from '../../server/utils/calls'
import { listHolds, MAX_HOLDS } from '../../server/utils/holds'
import { buildExport } from '../../server/utils/export'
import { fromLocal } from '../../shared/utils/zones'
import { createCallDoula, createEnrollment, createOffer, createUser, db, disconnect, newCall, redis } from './factories'

afterAll(disconnect)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
// Les réservations sont créées « maintenant » par la base : les tests partent donc de l'heure réelle.
const now = new Date()
const paris = (days: number, hour: number) => new Date(fromLocal(new Date(now.getTime() + days * DAY).toISOString().slice(0, 10), hour * 60, 'Europe/Paris'))
const book = async (doula: { id: string }, startsAt: Date, data: Partial<NewCall> = {}, at = now) => bookCall(db, redis, doula.id, await newCall(startsAt, data), at)
const find = (email: string) => db.discoveryCall.findFirstOrThrow({ where: { email }, orderBy: { createdAt: 'desc' } })

describe('réserver', () => {
  it('deux personnes, la même heure : une seule réussit', async () => {
    const doula = await createCallDoula()
    const results = await Promise.all(Array.from({ length: 8 }, () => book(doula, paris(3, 9))))
    expect(results.map(r => r.status).sort()).toEqual(['booked', ...Array(7).fill('taken')])
    expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(1)
  })

  it('refuse une heure passée, trop proche, trop loin, hors horaires ou décalée d\'une minute', async () => {
    const doula = await createCallDoula()
    for (const [name, date] of [['passée', paris(-1, 9)], ['trop proche', paris(0, 9)], ['trop loin', paris(32, 9)], ['hors horaires', paris(3, 15)], ['à cheval sur la fin', paris(3, 11.75)], ['décalée', new Date(paris(3, 9).getTime() + MINUTE)]] as const) {
      expect((await book(doula, date)).status, name).toBe('taken')
    }
    expect((await book(doula, paris(3, 9))).status).toBe('booked')
  })

  it('laisse la pause entre deux appels et respecte le maximum du jour', async () => {
    const doula = await createCallDoula({ breakMinutes: 20, maxPerDay: 2 })
    // 20 minutes d'appel et 20 de pause : un créneau toutes les 45 minutes
    expect((await book(doula, paris(3, 9))).status).toBe('booked')
    expect((await book(doula, paris(3, 9.5))).status).toBe('taken')
    expect((await book(doula, paris(3, 9.75))).status).toBe('booked')
    expect((await book(doula, paris(3, 10.5))).status).toBe('taken')
    expect((await book(doula, paris(4, 10.5))).status).toBe('booked')
  })

  it('tient compte des rendez-vous et des séances de groupe', async () => {
    const doula = await createCallDoula()
    const { enrollment } = await createEnrollment()
    await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: paris(3, 9), endsAt: paris(3, 10) } })
    const offer = await createOffer('GROUP')
    await db.cohort.create({ data: { offerId: offer.id, doulaId: doula.id, name: 'Test', capacity: 12, startsAt: paris(3, 11), endsAt: paris(3, 12), sessions: { create: { position: 1, title: 'Séance', startsAt: paris(3, 11), endsAt: paris(3, 12) } } } })
    const slots = (await getPublicSlots(db, redis, doula.id, now)).filter(slot => slot >= paris(3, 0).toISOString() && slot < paris(4, 0).toISOString())
    expect(slots).toEqual([paris(3, 10.5).toISOString()])
    expect((await book(doula, paris(3, 9.5))).status).toBe('taken')
    expect((await book(doula, paris(3, 11))).status).toBe('taken')
  })

  it('la base refuse elle-même un chevauchement entre appel, rendez-vous et séance, même en même temps', async () => {
    const doula = await createCallDoula()
    const { enrollment } = await createEnrollment()
    const offer = await createOffer('GROUP')
    const cohort = await db.cohort.create({ data: { offerId: offer.id, doulaId: doula.id, name: 'Test', capacity: 12, startsAt: paris(3, 9), endsAt: paris(3, 12) } })
    const time = { startsAt: paris(3, 9), endsAt: paris(3, 9.5) }
    const call = async () => db.discoveryCall.create({ data: { ...await newCall(time.startsAt), doulaId: doula.id, endsAt: time.endsAt } })
    const appointment = () => db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula.id, ...time } })
    const session = () => db.cohortSession.create({ data: { cohortId: cohort.id, position: 1, title: 'Séance', ...time } })
    const results = await Promise.allSettled([call(), appointment(), session(), call(), appointment()])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    for (const result of results) if (result.status === 'rejected') expect(String(result.reason)).toContain('no_overlap')
    // Un groupe confié à une doula déjà occupée
    const other = await db.cohort.create({ data: { offerId: offer.id, doulaId: (await createUser('DOULA')).id, name: 'Autre', capacity: 12, startsAt: paris(3, 9), endsAt: paris(3, 12), sessions: { create: { position: 1, title: 'Séance', ...time } } } })
    await expect(db.cohort.update({ where: { id: other.id }, data: { doulaId: doula.id } })).rejects.toThrow('no_overlap')
  })

  it('une mère qui a déjà un appel n\'en prend pas un second : le premier ne bouge pas', async () => {
    const [doula, other] = [await createCallDoula(), await createCallDoula()], mother = await createUser()
    const results = await Promise.all([book(doula, paris(3, 9), { userId: mother.id }), book(other, paris(4, 9), { userId: mother.id })])
    expect(results.map(({ status }) => status).sort()).toEqual(['booked', 'existing'])
    expect(await db.discoveryCall.count({ where: { userId: mother.id } })).toBe(1)
    expect(await db.callNotice.count({ where: { call: { userId: mother.id }, kind: 'BOOKED', cancelledAt: null } })).toBe(2)
  })

  it('un robot ne remplit pas le calendrier : tout s\'arrête au plafond', async () => {
    const doula = await createCallDoula()
    const times = [3, 4, 5, 6].flatMap(day => [9, 9.5, 10, 10.5].map(hour => paris(day, hour)))
    const results = []
    for (const time of times) results.push(await book(doula, time))
    expect(results.filter(r => r.status === 'booked')).toHaveLength(MAX_NEW_CALLS)
    expect(results.at(-1)!.status).toBe('full')
    expect(results.filter(r => r.status === 'booked' && r.count >= MAX_NEW_CALLS)).toHaveLength(1)
    expect(await getPublicSlots(db, redis, doula.id, now)).toEqual([])
    // Annuler ne redonne pas le droit de recommencer
    const call = await db.discoveryCall.findFirstOrThrow({ where: { doulaId: doula.id } })
    await cancelCall(db, call, 'GUEST')
    expect(await getPublicSlots(db, redis, doula.id, now)).toEqual([])
  })
})

describe('heure gardée avant la confirmation', () => {
  const hold = (doula: { id: string }, startsAt: Date, who: Partial<{ email: string, ip: string, browser: string }> = {}, at = now) =>
    holdCall(db, redis, { id: randomUUID(), doulaId: doula.id, startsAt, email: randomUUID(), ip: randomUUID(), browser: randomUUID(), ...who }, at)
  const isFree = async (doula: { id: string }, slot: Date, at = now) => (await getPublicSlots(db, redis, doula.id, at)).includes(slot.toISOString())
  const later = (minutes: number) => new Date(now.getTime() + minutes * MINUTE)

  it('elle disparaît pour les autres, puis se libère seule après quinze minutes', async () => {
    const doula = await createCallDoula(), slot = paris(3, 9)
    const held = await hold(doula, slot)
    expect(held).toEqual({ status: 'held', id: expect.any(String), until: later(15) })
    expect(await isFree(doula, slot)).toBe(false)
    expect((await hold(doula, slot)).status).toBe('taken')
    expect((await book(doula, slot)).status).toBe('taken')
    expect(await isFree(doula, slot, later(14.9))).toBe(false)
    expect(await isFree(doula, slot, later(15))).toBe(true)
    // Rien en base : ni la doula, ni l'administrateur ne peuvent le voir, et aucun message n'attend
    expect(await db.discoveryCall.count({ where: { doulaId: doula.id } })).toBe(0)
    expect(await db.callNotice.count({ where: { doulaId: doula.id } })).toBe(0)
  })

  it('la confirmation la transforme en appel, une seule fois ; un rendez-vous ou un déplacement ne la prend pas', async () => {
    const doula = await createCallDoula(), slot = paris(3, 9)
    const held = await hold(doula, slot)
    if (held.status !== 'held') throw new Error(held.status)
    await book(doula, paris(4, 9))
    const moving = await db.discoveryCall.findFirstOrThrow({ where: { doulaId: doula.id } })
    expect(await moveCall(db, redis, moving, slot, now)).toEqual({ status: 'taken' })
    const calls = await Promise.all([1, 2].map(async () => bookCall(db, redis, doula.id, await newCall(slot), now, held.id)))
    expect(calls.map(({ status }) => status).sort()).toEqual(['booked', 'taken'])
    expect((await listHolds(redis, now)).some(({ id }) => id === held.id)).toBe(false)
  })

  it('confirmée trop tard : réservée si l\'heure est encore libre, refusée si quelqu\'un l\'a prise', async () => {
    const doula = await createCallDoula()
    const [first, second] = [await hold(doula, paris(3, 9)), await hold(doula, paris(4, 9))]
    if (first.status !== 'held' || second.status !== 'held') throw new Error('heures non gardées')
    await book(doula, paris(4, 9), {}, later(16))
    expect((await bookCall(db, redis, doula.id, await newCall(paris(3, 9)), later(16), first.id)).status).toBe('booked')
    expect((await bookCall(db, redis, doula.id, await newCall(paris(4, 9)), later(16), second.id)).status).toBe('taken')
  })

  it('huit demandes au même moment pour la même heure : une seule est gardée', async () => {
    const doula = await createCallDoula()
    const results = await Promise.all(Array.from({ length: 8 }, () => hold(doula, paris(3, 9))))
    expect(results.map(({ status }) => status).sort()).toEqual(['held', ...Array(7).fill('taken')])
  })

  it('le même navigateur change d\'heure : la première se libère, et redemander un e-mail ne prolonge rien', async () => {
    const doula = await createCallDoula(), me = { email: randomUUID(), ip: randomUUID(), browser: randomUUID() }
    await hold(doula, paris(3, 9), me)
    expect(await hold(doula, paris(3, 9), me, later(5))).toMatchObject({ status: 'held', until: later(15) })
    expect((await hold(doula, paris(4, 9), me, later(6))).status).toBe('held')
    expect(await isFree(doula, paris(3, 9), later(6))).toBe(true)
    expect(await isFree(doula, paris(4, 9), later(6))).toBe(false)
  })

  it('limites : deux heures par adresse, cinq par origine', async () => {
    const doula = await createCallDoula({ maxPerDay: 20 }), email = randomUUID(), ip = randomUUID()
    for (const day of [3, 4, 5]) expect((await hold(doula, paris(day, 9), { email }, later(day))).status).toBe('held')
    // La plus ancienne s'en va : un inconnu ne peut pas empêcher cette personne de réserver
    expect((await listHolds(redis, later(5))).filter(hold => hold.email === email).map(({ startsAt }) => startsAt).sort()).toEqual([paris(4, 9), paris(5, 9)].map(date => date.getTime()))
    expect(MAX_HOLDS.email).toBe(2)
    for (const [i, hour] of [9.5, 10, 10.5, 11, 11.5].entries()) expect((await hold(doula, paris(6, hour), { ip }, later(i))).status, String(hour)).toBe('held')
    expect(await hold(doula, paris(7, 9), { ip }, later(6))).toEqual({ status: 'busy', until: later(15) })
    expect((await hold(doula, paris(7, 9), { ip }, later(15))).status).toBe('held')
  })

  it('les heures gardées comptent dans le plafond du jour', async () => {
    const doula = await createCallDoula({ maxPerDay: 20 })
    const times = [3, 4, 5].flatMap(day => [9, 9.5, 10, 10.5].map(hour => paris(day, hour)))
    for (const time of times) expect((await hold(doula, time)).status).toBe('held')
    expect(times).toHaveLength(MAX_NEW_CALLS)
    expect((await hold(doula, paris(6, 9))).status).toBe('full')
    expect(await getPublicSlots(db, redis, doula.id, now)).toEqual([])
    expect(await getPublicSlots(db, redis, doula.id, later(15))).not.toEqual([])
  })
})

describe('déplacer et annuler', () => {
  async function booked(startsAt = paris(3, 9)) {
    const doula = await createCallDoula(), mother = await createUser()
    await book(doula, startsAt, { userId: mother.id })
    return { doula, mother, call: await find(mother.email) }
  }

  it('libère l\'ancienne heure et prend la nouvelle, en une fois', async () => {
    const { doula, call } = await booked()
    expect(await getCallMoveSlots(db, redis, call, now)).not.toContain(paris(3, 9).toISOString())
    expect(await moveCall(db, redis, call, paris(4, 10), now)).toEqual({ status: 'moved' })
    const slots = await getPublicSlots(db, redis, doula.id, now)
    expect(slots).toContain(paris(3, 9).toISOString())
    expect(slots).not.toContain(paris(4, 10).toISOString())
    expect(await find(call.email)).toMatchObject({ startsAt: paris(4, 10), endsAt: new Date(paris(4, 10).getTime() + 20 * MINUTE), moves: 1 })
  })

  it('vers une heure prise : refusé, et l\'ancienne reste réservée', async () => {
    const { doula, call } = await booked()
    await book(doula, paris(4, 10))
    expect(await moveCall(db, redis, call, paris(4, 10), now)).toEqual({ status: 'taken' })
    expect((await find(call.email)).startsAt).toEqual(paris(3, 9))
  })

  it('deux personnes déplacent vers la même heure : une seule réussit', async () => {
    const { doula, call } = await booked()
    const other = await createUser()
    await book(doula, paris(3, 10), { userId: other.id })
    const results = await Promise.all([moveCall(db, redis, call, paris(5, 9), now), moveCall(db, redis, await find(other.email), paris(5, 9), now)])
    expect(results.map(r => r.status).sort()).toEqual(['moved', 'taken'])
  })

  it('annuler deux fois ne compte qu\'une fois, et un appel commencé ne bouge plus', async () => {
    const { call } = await booked()
    expect(await moveCall(db, redis, call, paris(4, 10), new Date(call.startsAt.getTime() + 1))).toEqual({ status: 'ended' })
    expect(await cancelCall(db, call, 'GUEST', undefined, new Date(call.startsAt.getTime() + 1))).toBe(false)
    expect(await cancelCall(db, call, 'GUEST')).toBe(true)
    expect(await cancelCall(db, call, 'GUEST')).toBe(false)
    expect(await moveCall(db, redis, call, paris(4, 10), now)).toEqual({ status: 'ended' })
  })

  it('une mère retrouve seulement son appel, et plus rien après la fin', async () => {
    const { mother, call } = await booked()
    const other = await booked()
    expect((await findOwnCall(db, mother.id, now))!.id).toBe(call.id)
    expect((await findOwnCall(db, other.mother.id, now))!.id).toBe(other.call.id)
    expect(await findOwnCall(db, (await createUser()).id, now)).toBeNull()
    expect(await findOwnCall(db, mother.id, call.endsAt)).toBeNull()
  })
})

describe('espace de la doula', () => {
  it('changer ses horaires garde les appels et montre les conflits', async () => {
    const doula = await createCallDoula()
    await book(doula, paris(3, 9))
    const data = await db.discoveryCall.findFirstOrThrow({ where: { doulaId: doula.id } })
    expect(await listConflicts(db, doula.id, now)).toEqual([])
    await saveHours(db, doula.id, [{ weekday: 1, startMinute: 1200, endMinute: 1260, purpose: 'BOTH' }])
    expect(await listConflicts(db, doula.id, now)).toEqual([data.id])
    expect((await readCalendar(db, doula.id, now)).conflicts).toBe(1)
    expect((await find(data.email)).status).toBe('BOOKED')
  })

  it('un jour bloqué, une ouverture en plus, puis les réglages', async () => {
    const doula = await createUser('DOULA')
    const day = paris(3, 9).toISOString().slice(0, 10)
    expect(await addException(db, doula.id, { kind: 'OPEN', firstDay: day, lastDay: day, startMinute: 600, endMinute: 660, purpose: 'BOTH' })).toBe(true)
    expect(await getPublicSlots(db, redis, doula.id, now)).toEqual([paris(3, 10).toISOString(), paris(3, 10.5).toISOString()])
    await addException(db, doula.id, { kind: 'BLOCKED', firstDay: day, lastDay: day, startMinute: 0, endMinute: 1440, purpose: 'BOTH' })
    expect(await getPublicSlots(db, redis, doula.id, now)).toEqual([])
    await saveSettings(db, doula.id, { meetingUrl: 'https://visio.example.com/a', minNoticeHours: 48, openDays: 10, breakMinutes: 15, maxPerDay: 2 })
    expect((await readCalendar(db, doula.id, now)).settings).toEqual({ meetingUrl: 'https://visio.example.com/a', minNoticeHours: 48, openDays: 10, breakMinutes: 15, maxPerDay: 2 })
  })

  it('deux enregistrements simultanés des horaires ne s\'ajoutent pas', async () => {
    const doula = await createCallDoula()
    await Promise.all([1, 2, 3].map(() => saveHours(db, doula.id, [{ weekday: 1, startMinute: 540, endMinute: 600, purpose: 'BOTH' }])))
    expect((await readCalendar(db, doula.id, now)).hours).toHaveLength(1)
  })

  it('« fait » ou « absente » : seulement ses appels, et une fois commencés', async () => {
    const doula = await createCallDoula()
    await book(doula, paris(3, 9))
    const data = await db.discoveryCall.findFirstOrThrow({ where: { doulaId: doula.id } })
    const later = new Date(data.startsAt.getTime() + 1)
    expect(await markCall(db, doula.id, data.id, 'COMPLETED', now)).toBe(false)
    expect(await markCall(db, (await createUser('DOULA')).id, data.id, 'COMPLETED', later)).toBe(false)
    expect(await markCall(db, doula.id, data.id, 'COMPLETED', later)).toBe(true)
    expect(await markCall(db, doula.id, data.id, 'NO_SHOW', later)).toBe(true)
  })

  it('la base refuse un lien http, un numéro sans appel téléphonique et une plage qui en chevauche une autre', async () => {
    const doula = await createCallDoula()
    await expect(db.doulaCalendar.update({ where: { doulaId: doula.id }, data: { meetingUrl: 'http://visio.example.com' } })).rejects.toThrow()
    await expect(db.doulaCalendar.update({ where: { doulaId: doula.id }, data: { maxPerDay: 0 } })).rejects.toThrow()
    await expect(db.availabilityHours.create({ data: { doulaId: doula.id, weekday: 1, startMinute: 600, endMinute: 660, purpose: 'BOTH' } })).rejects.toThrow()
    await expect(db.discoveryCall.create({ data: { ...await newCall(paris(3, 9), { phone: '+33612345678' }), doulaId: doula.id, endsAt: paris(3, 9.5) } })).rejects.toThrow()
  })
})

describe('compte', () => {
  it('l\'export contient l\'appel et le numéro ; la suppression l\'efface et rend l\'heure', async () => {
    const doula = await createCallDoula()
    const mother = await createUser()
    await book(doula, paris(3, 9), { channel: 'PHONE', phone: '+33612345678', userId: mother.id })
    expect((await buildExport(db, mother.id, [])).appelsDecouverte).toMatchObject([{ telephone: '+33612345678', moyen: 'PHONE', statut: 'BOOKED' }])
    const freed = await deleteAccount(db, redis, mother.id)
    expect(freed).toMatchObject([{ startsAt: paris(3, 9), doula: { id: doula.id } }])
    expect(await db.discoveryCall.count({ where: { email: mother.email } })).toBe(0)
    expect(await getPublicSlots(db, redis, doula.id, now)).toContain(paris(3, 9).toISOString())
  })

  it('après un changement d\'adresse, l\'appel à venir suit', async () => {
    const doula = await createCallDoula()
    const mother = await createUser()
    await book(doula, paris(3, 9), { userId: mother.id })
    const email = `${randomUUID()}@example.com`
    await changeEmail(db, mother.id, email)
    const call = await find(email)
    expect(call).toMatchObject({ userId: mother.id, startsAt: paris(3, 9) })
    expect(await db.callNotice.count({ where: { callId: call.id, kind: 'BOOKED', party: 'GUEST', cancelledAt: null } })).toBe(2)
  })

  it('un appel pris exprès avec une autre adresse ne suit pas le changement', async () => {
    const doula = await createCallDoula()
    const mother = await createUser()
    const other = `${randomUUID()}@example.com`
    await book(doula, paris(3, 9), { email: other, userId: mother.id })
    await changeEmail(db, mother.id, `${randomUUID()}@example.com`)
    expect((await find(other)).userId).toBe(mother.id)
  })
})
