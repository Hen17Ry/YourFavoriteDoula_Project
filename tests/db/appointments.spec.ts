import { afterAll, describe, expect, it } from 'vitest'
import { bookAppointment, getAppointmentBalance, NoBookableAppointmentError } from '../../server/utils/appointments'
import { at, createEnrollment, createUser, db, disconnect } from './factories'

afterAll(disconnect)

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

  it('refuse de réserver plus que le nombre réservable', async () => {
    const { doula, enrollment } = await createEnrollment(1)
    const book = (hour: number) =>
      bookAppointment(db, { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(hour), endsAt: at(hour + 1) })

    const { id } = await book(0)
    expect(await getAppointmentBalance(db, enrollment.id)).toEqual({ remaining: 1, bookable: 0 })
    await expect(book(2)).rejects.toThrow(NoBookableAppointmentError)

    await db.appointment.update({ where: { id }, data: { status: 'CANCELLED' } })
    await book(2)
  })

  it('résiste à cinq réservations simultanées pour deux places', async () => {
    const { doula, enrollment } = await createEnrollment(2)
    const results = await Promise.allSettled([0, 1, 2, 3, 4].map(hour =>
      bookAppointment(db, { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(hour), endsAt: at(hour + 1) }),
    ))

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(2)
    expect(await db.appointment.count({ where: { enrollmentId: enrollment.id } })).toBe(2)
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
