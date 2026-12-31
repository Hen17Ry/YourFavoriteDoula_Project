import { afterAll, describe, expect, it } from 'vitest'
import { bookAppointment, cancelAppointment, cancelSuspended, getAppointmentBalance, getAppointmentSlots, getBookingState, findBookingAccess, markAppointment, moveAppointment, reopenBooking } from '../../server/utils/appointments'
import { fromLocal, getLocalMinute } from '../../shared/utils/zones'
import { at, createCallDoula, createEnrollment, createOffer, createUser, db, disconnect, redis } from './factories'

afterAll(disconnect)

const HOUR = 3_600_000, DAY = 24 * HOUR
const now = new Date('2027-01-10T08:00:00Z')
/** 9 h ou 10 h 45 à Paris, `days` jours après « maintenant ». */
const paris = (days: number, hour = 9) => new Date(Date.UTC(2027, 0, 10 + days, 0, Math.round(hour * 60)) - HOUR)
/** Une mère suivie par une doula ouverte tous les jours de 9 h à 12 h. */
async function follow(includedAppointments = 5, { endsAt = new Date(now.getTime() + 200 * DAY), status = 'ACTIVE' as 'ACTIVE' | 'SUSPENDED' } = {}) {
  const mother = await createUser(), doula = await createCallDoula(), offer = await createOffer()
  await db.doulaCalendar.update({ where: { doulaId: doula.id }, data: { breakMinutes: 0, minNoticeHours: 1, openDays: 90 } })
  const enrollment = await db.enrollment.create({ data: { userId: mother.id, offerId: offer.id, doulaId: doula.id, includedAppointments, startsAt: new Date(now.getTime() - DAY), endsAt, status } })
  const book = (startsAt: Date, time = now) => bookAppointment(db, redis, mother.id, startsAt, time)
  const put = (startsAt: Date, status: 'SCHEDULED' | 'NO_SHOW' | 'CANCELLED' | 'COMPLETED' = 'SCHEDULED') => db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: doula.id, startsAt, endsAt: new Date(startsAt.getTime() + 1.5 * HOUR), status, datedAt: now } })
  const state = async (time = now) => getBookingState(db, (await findBookingAccess(db, mother.id, time))!)
  return { mother, doula, offer, enrollment, book, put, state }
}

describe('solde et rendez-vous réservables', () => {
  it('compte séparément tenus, prévus, annulés et absences', async () => {
    const { doula, enrollment } = await createEnrollment(5)
    const statuses = ['COMPLETED', 'COMPLETED', 'SCHEDULED', 'CANCELLED', 'NO_SHOW'] as const
    await db.appointment.createMany({
      data: statuses.map((status, index) => ({
        enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(index), endsAt: at(index + 1), status,
      })),
    })

    // Achetés 5, tenus 2, prévu 1 ; l'annulation et l'absence ne coûtent rien.
    expect(await getAppointmentBalance(db, enrollment.id)).toEqual({ remaining: 3, bookable: 2 })
  })

  it('refuse de réserver plus que le nombre acheté ; une annulation le rend', async () => {
    const { mother, enrollment, book } = await follow(1)
    const first = await book(paris(3))
    expect(first.status).toBe('done')
    expect(await getAppointmentBalance(db, enrollment.id)).toEqual({ remaining: 1, bookable: 0 })
    expect((await book(paris(4))).status).toBe('none')
    expect(await cancelAppointment(db, { motherId: mother.id }, (first as { id: string }).id, now)).toBe('done')
    expect((await book(paris(4))).status).toBe('done')
  })

  it('cinq demandes simultanées pour le dernier rendez-vous : une seule passe', async () => {
    const { enrollment, book } = await follow(1)
    const results = await Promise.all([3, 4, 5, 6, 7].map(day => book(paris(day))))
    expect(results.map(({ status }) => status).sort()).toEqual(['done', 'none', 'none', 'none', 'none'])
    expect(await db.appointment.count({ where: { enrollmentId: enrollment.id } })).toBe(1)
  })

  it('deux clientes veulent la même heure : une seule l\'obtient', async () => {
    const { doula, offer, book } = await follow()
    const other = await createUser()
    await db.enrollment.create({ data: { userId: other.id, offerId: offer.id, doulaId: doula.id, includedAppointments: 5, startsAt: now, endsAt: new Date(now.getTime() + 90 * DAY) } })
    const results = await Promise.all([book(paris(3)), bookAppointment(db, redis, other.id, paris(3), now)])
    expect(results.map(({ status }) => status).sort()).toEqual(['done', 'taken'])
  })
})

describe('réserver chez sa doula', () => {
  it('1 h 30, dans les heures ouvertes aux rendez-vous seulement', async () => {
    const { doula, enrollment, book } = await follow()
    const slots = async () => (await getAppointmentSlots(db, redis, enrollment, now)).filter(slot => slot < paris(2, 0).getTime() + DAY && slot >= paris(2, 0).getTime())
    expect(await slots()).toEqual([paris(2, 9).getTime(), paris(2, 10.5).getTime()])
    await db.availabilityHours.updateMany({ where: { doulaId: doula.id }, data: { purpose: 'CALLS' } })
    expect(await slots()).toEqual([])
    expect((await book(paris(2))).status).toBe('taken')
    await db.availabilityHours.updateMany({ where: { doulaId: doula.id }, data: { purpose: 'APPOINTMENTS' } })
    expect(await slots()).toHaveLength(2)
  })

  it('jamais après la fin de son accès, ni une fois l\'accès terminé', async () => {
    const { enrollment, mother, book } = await follow(5, { endsAt: paris(5, 10) })
    expect((await getAppointmentSlots(db, redis, enrollment, now)).at(-1)).toBe(paris(4, 10.5).getTime())
    expect((await book(paris(5))).status).toBe('taken')
    expect((await bookAppointment(db, redis, mother.id, paris(6), paris(5, 11))).status).toBe('closed')
  })

  it('accès suspendu : aucune réservation ; les rendez-vous prévus restent, jusqu\'à la décision de l\'administrateur', async () => {
    const { enrollment, mother, doula, book, put } = await follow(5, { status: 'SUSPENDED' })
    const { id } = await put(paris(6))
    expect((await book(paris(3))).status).toBe('suspended')
    expect(await moveAppointment(db, redis, { motherId: mother.id }, id, paris(4), now)).toBe('suspended')
    expect(await db.appointment.findUnique({ where: { id } })).toMatchObject({ status: 'SCHEDULED' })
    const order = await db.order.create({ data: { userId: mother.id, offerId: enrollment.offerId, totalCents: 1, currency: 'EUR', termsVersion: 'test', termsAcceptedAt: now } })
    await db.enrollment.update({ where: { id: enrollment.id }, data: { orderId: order.id } })
    const admin = await createUser('ADMIN')
    expect(await cancelSuspended(db, admin.id, order.id, 2, now)).toBe('changed')
    expect(await cancelSuspended(db, admin.id, order.id, 1, now)).toBe('done')
    expect(await db.appointment.findUnique({ where: { id } })).toMatchObject({ status: 'CANCELLED' })
    expect((await db.agendaNotice.findMany({ where: { appointmentId: id, kind: 'CANCELLED' } })).map(({ userId }) => userId).sort()).toEqual([mother.id, doula.id].sort())
  })

  it('déplacer et annuler jusqu\'à 24 h avant, pas ensuite ; jamais celui d\'une autre', async () => {
    const { mother, doula, put } = await follow()
    const { id } = await put(paris(3)), me = { motherId: mother.id }
    expect(await moveAppointment(db, redis, me, id, paris(4), now)).toBe('done')
    expect(await db.appointment.findUnique({ where: { id } })).toMatchObject({ startsAt: paris(4), endsAt: paris(4, 10.5), moves: 1 })
    expect(await moveAppointment(db, redis, me, id, paris(4, 3), now)).toBe('taken')
    // Pile 24 heures avant : encore permis. Une seconde plus tard, elle écrit à sa doula, qui peut toujours.
    expect(await cancelAppointment(db, me, id, new Date(paris(3).getTime() + 1000))).toBe('late')
    expect(await moveAppointment(db, redis, me, id, paris(6), new Date(paris(3).getTime() + 1000))).toBe('late')
    for (const actor of [{ motherId: (await createUser()).id }, { doulaId: (await createCallDoula()).id }]) {
      expect(await cancelAppointment(db, actor, id, now)).toBe('unknown')
      expect(await moveAppointment(db, redis, actor, id, paris(6), now)).toBe('unknown')
    }
    expect(await cancelAppointment(db, { doulaId: doula.id }, id, new Date(paris(3).getTime() + 1000))).toBe('done')
  })

  it.each([
    // Le dernier dimanche de mars, l'horloge avance ; le dernier d'octobre, elle recule. Toronto change deux semaines plus tôt au printemps.
    ['Europe/Paris', '2027-03-28', 23], ['Europe/Zurich', '2027-03-28', 23], ['America/Toronto', '2027-03-14', 23],
    ['Europe/Paris', '2027-10-31', 25], ['Europe/Zurich', '2027-10-31', 25], ['America/Toronto', '2027-11-07', 25],
  ])('%s, le %s : 9 h reste 9 h, et une nuit de %i heures n\'en déplace aucune', async (zone, day, hours) => {
    const start = fromLocal(day, 0, zone), before = new Date(start - 3 * DAY)
    const { doula, mother, enrollment } = await follow(5, { endsAt: new Date(start + 90 * DAY) })
    await db.user.update({ where: { id: doula.id }, data: { timezone: zone } })
    const end = start + hours * HOUR
    expect(end).toBe(fromLocal(new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10), 0, zone))
    const slots = (await getAppointmentSlots(db, redis, enrollment, before)).filter(slot => slot >= start && slot < end)
    expect(slots.map(slot => getLocalMinute(slot, zone))).toEqual([540, 630])
    expect((await bookAppointment(db, redis, mother.id, new Date(slots[0]!), before)).status).toBe('done')
    // La veille à la même heure de l'horloge, il reste 23 ou 25 heures : la règle compte de vraies heures
    const { id } = await db.appointment.findFirstOrThrow({ where: { enrollmentId: enrollment.id } })
    const eve = new Date(fromLocal(new Date(Date.parse(`${day}T00:00:00Z`) - DAY).toISOString().slice(0, 10), 540, zone))
    expect(await cancelAppointment(db, { motherId: mother.id }, id, eve)).toBe(hours === 23 ? 'late' : 'done')
  })
})

describe('après le rendez-vous', () => {
  it('une absence n\'est pas comptée ; après deux, la doula rouvre la réservation', async () => {
    const { enrollment, doula, book, put, state } = await follow(3)
    const past = [await put(paris(-3)), await put(paris(-2))]
    expect(await markAppointment(db, doula.id, past[0]!.id, 'NO_SHOW', now)).toBe('done')
    expect(await getAppointmentBalance(db, enrollment.id)).toEqual({ remaining: 3, bookable: 2 })
    expect(await state()).toBe('open')
    await markAppointment(db, doula.id, past[1]!.id, 'NO_SHOW', now)
    expect(await state()).toBe('absences')
    expect((await book(paris(3))).status).toBe('absences')
    expect(await reopenBooking(db, (await createCallDoula()).id, enrollment.id, now)).toBe(false)
    expect(await reopenBooking(db, doula.id, enrollment.id, now)).toBe(true)
    expect((await book(paris(3))).status).toBe('done')
  })

  it('un rendez-vous annulé remis en « prévu » revérifie le nombre restant, l\'heure et la fin d\'accès', async () => {
    const { mother, doula, offer, enrollment, put } = await follow(1)
    const cancelled = await put(paris(5), 'CANCELLED'), planned = await put(paris(6))
    const restore = (time = now) => markAppointment(db, doula.id, cancelled.id, 'SCHEDULED', time)
    expect(await restore()).toBe('none')
    await cancelAppointment(db, { motherId: mother.id }, planned.id, now)
    // L'heure a été donnée à une autre
    const other = await createUser()
    const rival = await db.enrollment.create({ data: { userId: other.id, offerId: offer.id, doulaId: doula.id, includedAppointments: 5, startsAt: now, endsAt: new Date(now.getTime() + 90 * DAY) } })
    const taken = await db.appointment.create({ data: { enrollmentId: rival.id, doulaId: doula.id, startsAt: paris(5, 10), endsAt: paris(5, 11.5) } })
    expect(await restore()).toBe('taken')
    await db.appointment.delete({ where: { id: taken.id } })
    await db.enrollment.update({ where: { id: enrollment.id }, data: { endsAt: paris(5, 10) } })
    expect(await restore()).toBe('closed')
    await db.enrollment.update({ where: { id: enrollment.id }, data: { endsAt: paris(20) } })
    expect(await Promise.all([restore(), restore()])).toEqual(['done', 'done'])
    expect(await getAppointmentBalance(db, enrollment.id)).toEqual({ remaining: 1, bookable: 0 })
    // Chacune une seule fois prévenue, et plus rien à remettre une fois l'heure passée
    expect(await db.agendaNotice.count({ where: { appointmentId: cancelled.id, kind: 'BOOKED', cancelledAt: null } })).toBe(2)
    expect(await restore(paris(5, 9.5))).toBe('done')
    expect(await markAppointment(db, doula.id, cancelled.id, 'COMPLETED', paris(4))).toBe('ended')
  })
})

describe('agenda de la doula', () => {
  it('refuse un chevauchement, même partiel', async () => {
    const { doula, enrollment } = await createEnrollment()
    const create = (start: number, end: number, doulaId = doula.id) =>
      db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId, startsAt: at(start), endsAt: at(end) } })
    await create(0, 1.5)

    await expect(create(0, 1.5)).rejects.toThrow(/appointments_no_overlap/)
    await expect(create(1, 2)).rejects.toThrow(/appointments_no_overlap/)
    await expect(create(0.5, 1)).rejects.toThrow(/appointments_no_overlap/)

    // Une autre doula est libre à la même heure.
    await create(0, 1.5, (await createUser('DOULA')).id)
  })

  it('accepte deux rendez-vous qui se suivent exactement', async () => {
    const { doula, enrollment } = await createEnrollment()
    const base = { enrollmentId: enrollment.id, doulaId: doula.id }
    await db.appointment.create({ data: { ...base, startsAt: at(0), endsAt: at(1.5) } })
    await db.appointment.create({ data: { ...base, startsAt: at(1.5), endsAt: at(3) } })
  })

  it('libère le créneau après une annulation, sans pouvoir la défaire s\'il est repris', async () => {
    const { doula, enrollment } = await createEnrollment()
    const data = { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(0), endsAt: at(1) }
    const { id } = await db.appointment.create({ data })
    await db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } })
    await db.appointment.create({ data })

    const restore = db.appointment.update({ where: { id }, data: { status: 'SCHEDULED' } })
    await expect(restore).rejects.toThrow(/appointments_no_overlap/)
  })

  it('refuse un rendez-vous qui finit avant de commencer', async () => {
    const { doula, enrollment } = await createEnrollment()
    const create = db.appointment.create({
      data: { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(1), endsAt: at(1) },
    })
    await expect(create).rejects.toThrow(/appointments_end_after_start/)
  })

  it('applique les mêmes règles aux appels découverte', async () => {
    const { id: doulaId } = await createUser('DOULA')
    const book = (start: number, end: number) =>
      db.discoveryCall.create({
        data: {
          doulaId, firstName: 'Test', email: 'appel@example.com', timezone: 'Europe/Paris', startsAt: at(start), endsAt: at(end),
        },
      })
    const { id } = await book(0, 1)

    await expect(book(0.5, 1.5)).rejects.toThrow(/discovery_calls_no_overlap/)
    await book(1, 2)
    await db.discoveryCall.update({ where: { id }, data: { status: 'CANCELLED' } })
    await book(0, 1)
  })
})
