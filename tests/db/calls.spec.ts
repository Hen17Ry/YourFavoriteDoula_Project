import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { changeEmail } from '../../server/utils/account'
import { deleteAccount } from '../../server/utils/accounts'
import { addException, readCalendar, saveHours, saveSettings } from '../../server/utils/calendar'
import { bookCall, cancelCall, findCallByToken, getCallMoveSlots, getPublicSlots, listConflicts, markCall, MAX_NEW_CALLS, moveCall } from '../../server/utils/calls'
import type { NewCall } from '../../server/utils/calls'
import { randomToken, sha256 } from '../../server/utils/crypto'
import { buildExport } from '../../server/utils/export'
import { fromLocal } from '../../shared/utils/zones'
import { createCallDoula, createEnrollment, createOffer, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
// Les réservations sont créées « maintenant » par la base : les tests partent donc de l'heure réelle.
const now = new Date()
const paris = (days: number, hour: number) => new Date(fromLocal(new Date(now.getTime() + days * DAY).toISOString().slice(0, 10), hour * 60, 'Europe/Paris'))
const guest = (startsAt: Date, data: Partial<NewCall> = {}): NewCall => ({ id: randomUUID(), firstName: 'Nina', email: `${randomUUID()}@example.com`, channel: 'VIDEO', phone: null, timezone: 'America/Toronto', userId: null, startsAt, ...data })
const book = (doula: { id: string }, startsAt: Date, data: Partial<NewCall> = {}, at = now) => bookCall(db, redis, doula.id, guest(startsAt, data), at)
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
    const call = () => db.discoveryCall.create({ data: { ...guest(time.startsAt), doulaId: doula.id, endsAt: time.endsAt } })
    const appointment = () => db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula.id, ...time } })
    const session = () => db.cohortSession.create({ data: { cohortId: cohort.id, position: 1, title: 'Séance', ...time } })
    const results = await Promise.allSettled([call(), appointment(), session(), call(), appointment()])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    for (const result of results) if (result.status === 'rejected') expect(String(result.reason)).toContain('no_overlap')
    // Un groupe confié à une doula déjà occupée
    const other = await db.cohort.create({ data: { offerId: offer.id, doulaId: (await createUser('DOULA')).id, name: 'Autre', capacity: 12, startsAt: paris(3, 9), endsAt: paris(3, 12), sessions: { create: { position: 1, title: 'Séance', ...time } } } })
    await expect(db.cohort.update({ where: { id: other.id }, data: { doulaId: doula.id } })).rejects.toThrow('no_overlap')
  })

  it('une adresse qui a déjà un appel : même réponse, aucun second appel, et l\'heure disparaît quand même', async () => {
    const doula = await createCallDoula()
    const email = `${randomUUID()}@example.com`
    expect((await book(doula, paris(3, 9), { email })).status).toBe('booked')
    expect((await book(doula, paris(4, 9), { email })).status).toBe('booked')
    expect(await db.discoveryCall.count({ where: { email } })).toBe(1)
    const call = await find(email)
    expect(call.startsAt).toEqual(paris(3, 9))
    expect(await db.callNotice.count({ where: { callId: call.id, kind: 'EXISTING', party: 'GUEST' } })).toBe(1)
    expect(await db.callNotice.count({ where: { callId: call.id, kind: 'EXISTING', party: 'DOULA' } })).toBe(0)
    // Les rappels du vrai appel restent prévus
    expect(await db.callNotice.count({ where: { callId: call.id, kind: { in: ['DAY_BEFORE', 'HOUR_BEFORE'] }, cancelledAt: null } })).toBe(4)
    expect(await getPublicSlots(db, redis, doula.id, now)).not.toContain(paris(4, 9).toISOString())
    expect((await book(doula, paris(4, 9))).status).toBe('taken')
    // Même bien plus tard, l'heure ne redevient pas libre
    expect(await getPublicSlots(db, redis, doula.id, paris(2, 12))).not.toContain(paris(4, 9).toISOString())
  })

  it('la même adresse, cinq fois au même moment sur la même heure : une seule réponse « oui », avec ou sans appel existant', async () => {
    const doula = await createCallDoula()
    for (const isKnown of [false, true]) {
      const email = `${randomUUID()}@example.com`
      if (isKnown) await book(doula, paris(3, 9), { email })
      const results = await Promise.all(Array.from({ length: 5 }, () => book(doula, paris(isKnown ? 4 : 5, 9), { email })))
      expect(results.map(({ status }) => status).sort(), `connue : ${isKnown}`).toEqual(['booked', 'taken', 'taken', 'taken', 'taken'])
    }
  })

  it('des leurres posés jour après jour ne ferment pas l\'agenda : douze au plus à la fois', async () => {
    const doula = await createCallDoula()
    const email = `${randomUUID()}@example.com`
    await book(doula, paris(20, 9), { email })
    const before = (await getPublicSlots(db, redis, doula.id, now)).length
    // Trois jours de suite, dix demandes par jour avec la même adresse
    for (let day = 0; day < 3; day++) {
      const at = new Date(now.getTime() + day * DAY)
      for (let i = 0; i < 10; i++) {
        const [slot] = (await getPublicSlots(db, redis, doula.id, at)).slice(-1)
        if (slot) await book(doula, new Date(slot), { email }, at)
      }
    }
    expect(await redis.zcard(`call-decoys:${doula.id}`)).toBe(MAX_NEW_CALLS)
    expect((await getPublicSlots(db, redis, doula.id, new Date(now.getTime() + 4 * DAY))).length).toBeGreaterThan(before / 2)
  })

  it('un robot ne remplit pas le calendrier : tout s\'arrête au plafond, leurres compris', async () => {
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

describe('déplacer et annuler', () => {
  async function booked() {
    const doula = await createCallDoula()
    const data = guest(paris(3, 9))
    await bookCall(db, redis, doula.id, data, now)
    const token = randomToken()
    await db.callLink.create({ data: { tokenHash: sha256(token), callId: data.id } })
    return { doula, token, call: await find(data.email) }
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
    const other = guest(paris(3, 10))
    await bookCall(db, redis, doula.id, other, now)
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

  it('un lien ouvre seulement son appel, et plus rien après la fin', async () => {
    const { token, call } = await booked()
    const other = await booked()
    expect((await findCallByToken(db, token, now))!.id).toBe(call.id)
    expect((await findCallByToken(db, other.token, now))!.id).toBe(other.call.id)
    expect(await findCallByToken(db, randomToken(), now)).toBeNull()
    expect(await findCallByToken(db, sha256(token), now)).toBeNull()
    expect(await findCallByToken(db, token, call.endsAt)).toBeNull()
    expect(JSON.stringify(await db.callLink.findMany({ where: { callId: call.id } }))).not.toContain(token)
  })
})

describe('espace de la doula', () => {
  it('changer ses horaires garde les appels et montre les conflits', async () => {
    const doula = await createCallDoula()
    const data = guest(paris(3, 9))
    await bookCall(db, redis, doula.id, data, now)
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
    const data = guest(paris(3, 9))
    await bookCall(db, redis, doula.id, data, now)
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
    await expect(db.discoveryCall.create({ data: { ...guest(paris(3, 9), { phone: '+33612345678' }), doulaId: doula.id, endsAt: paris(3, 9.5) } })).rejects.toThrow()
  })
})

describe('compte', () => {
  it('l\'export contient l\'appel et le numéro ; la suppression l\'efface et rend l\'heure', async () => {
    const doula = await createCallDoula()
    const mother = await createUser()
    await book(doula, paris(3, 9), { email: mother.email, channel: 'PHONE', phone: '+33612345678', userId: mother.id })
    expect((await buildExport(db, mother.id, [])).appelsDecouverte).toMatchObject([{ telephone: '+33612345678', moyen: 'PHONE', statut: 'BOOKED' }])
    const freed = await deleteAccount(db, redis, mother.id)
    expect(freed).toMatchObject([{ startsAt: paris(3, 9), doula: { id: doula.id } }])
    expect(await db.discoveryCall.count({ where: { email: mother.email } })).toBe(0)
    expect(await getPublicSlots(db, redis, doula.id, now)).toContain(paris(3, 9).toISOString())
  })

  it('après un changement d\'adresse, l\'appel à venir suit', async () => {
    const doula = await createCallDoula()
    const mother = await createUser()
    await book(doula, paris(3, 9), { email: mother.email })
    const email = `${randomUUID()}@example.com`
    const token = randomToken()
    await db.callLink.create({ data: { tokenHash: sha256(token), callId: (await find(mother.email)).id } })
    await changeEmail(db, mother.id, email)
    const call = await find(email)
    expect(call).toMatchObject({ userId: mother.id, startsAt: paris(3, 9) })
    // Qui lit encore l'ancienne boîte ne peut plus rien changer
    expect(await findCallByToken(db, token, now)).toBeNull()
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
