import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import { deleteAccount } from '../../server/utils/accounts'
import { at, createCohort, createEnrollment, createOrder, createUser, createWeeklyMessage, db, disconnect, redis } from './factories'

afterAll(disconnect)

/** Une mère avec au moins une ligne dans chaque table qui la concerne. */
async function createFullAccount() {
  const { mother, doula, enrollment } = await createEnrollment()
  const userId = mother.id
  const cohort = await createCohort()
  const order = await createOrder(userId, cohort.id)
  const payment = await db.payment.create({
    data: { orderId: order.id, amountCents: 49000, currency: 'EUR', dueAt: at(0), paidAt: at(0), status: 'PAID' },
  })
  await db.refund.create({ data: { paymentId: payment.id, amountCents: 1000, currency: 'EUR' } })
  await db.enrollment.update({ where: { id: enrollment.id }, data: { orderId: order.id } })
  await db.appointment.create({
    data: { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(0), endsAt: at(1) },
  })

  const courseModule = await db.module.create({
    data: { slug: randomUUID(), position: Math.floor(Math.random() * 1_000_000_000) + 100 },
  })
  const weeklyMessage = await createWeeklyMessage(3)
  await db.consent.create({ data: { userId, type: 'HEALTH_DATA', textVersion: 'v1', grantedAt: at(0) } })
  await db.journey.create({ data: { userId, dueDate: at(0) } })
  await db.moduleProgress.create({ data: { userId, moduleId: courseModule.id } })
  await db.weeklyMessageDelivery.create({ data: { userId, weeklyMessageId: weeklyMessage.id, channel: 'EMAIL' } })
  await db.plan.create({ data: { userId, type: 'BIRTH', content: {} } })
  await db.medicalNote.create({ data: { userId, kind: 'NOTE', body: 'Test' } })
  await db.message.create({ data: { motherId: userId, senderId: userId, body: 'Question' } })
  await db.message.create({ data: { motherId: userId, senderId: doula.id, body: 'Réponse' } })

  const call = { doulaId: doula.id, firstName: 'Test', email: mother.email, timezone: 'Europe/Paris' }
  await db.discoveryCall.create({ data: { ...call, userId, startsAt: at(0), endsAt: at(1) } })
  await db.discoveryCall.create({ data: { ...call, startsAt: at(1), endsAt: at(2) } }) // pris sans compte

  return { mother, doula, enrollment, order }
}

async function countPersonalData(userId: string, email: string, enrollmentId: string) {
  const where = { userId }
  return {
    user: await db.user.count({ where: { id: userId } }),
    consents: await db.consent.count({ where }),
    journeys: await db.journey.count({ where }),
    enrollments: await db.enrollment.count({ where }),
    appointments: await db.appointment.count({ where: { enrollmentId } }),
    progress: await db.moduleProgress.count({ where }),
    deliveries: await db.weeklyMessageDelivery.count({ where }),
    plans: await db.plan.count({ where }),
    notes: await db.medicalNote.count({ where }),
    messages: await db.message.count({ where: { motherId: userId } }),
    calls: await db.discoveryCall.count({ where: { email } }),
  }
}

describe('deleteAccount', () => {
  it('supprime les données personnelles et de santé, et garde la commande sans lien', async () => {
    const { mother, doula, enrollment, order } = await createFullAccount()
    const other = await createFullAccount()
    const count = () => countPersonalData(mother.id, mother.email, enrollment.id)
    const countOther = () => countPersonalData(other.mother.id, other.mother.email, other.enrollment.id)
    const otherBefore = await countOther()
    expect(Object.values(await count()).every(n => n > 0)).toBe(true)

    await deleteAccount(db, redis, mother.id)

    expect(Object.values(await count()).every(n => n === 0)).toBe(true)
    const kept = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { payments: { include: { refunds: true } } },
    })
    expect(kept).toMatchObject({ userId: null, cohortId: null, totalCents: 49000, termsVersion: 'test' })
    expect(kept.payments[0]?.refunds).toHaveLength(1)

    expect(await db.user.count({ where: { id: doula.id } })).toBe(1)
    expect(await countOther()).toEqual(otherBefore)
  })

  it('refuse de supprimer une doula qui a encore des rendez-vous, sans rien effacer', async () => {
    const { doula, mother } = await createFullAccount()
    await expect(deleteAccount(db, redis, doula.id)).rejects.toMatchObject({ code: 'P2003' })
    expect(await db.user.count({ where: { id: { in: [doula.id, mother.id] } } })).toBe(2)
  })

  it('supprime un compte vide', async () => {
    const { id } = await createUser()
    await deleteAccount(db, redis, id)
    expect(await db.user.count({ where: { id } })).toBe(0)
  })
})
