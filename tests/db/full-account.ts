import { randomUUID } from 'node:crypto'
import { at, createCohort, createEnrollment, createMessage, createOrder, createPlan, createVisit, createWeeklyMessage, db } from './factories'

/** Une mère avec au moins une ligne dans chaque table qui la concerne. */
export async function createFullAccount() {
  const { mother, doula, enrollment } = await createEnrollment()
  const userId = mother.id
  const cohort = await createCohort()
  const order = await createOrder(userId, cohort.id)
  const payment = await db.payment.create({
    data: { orderId: order.id, amountCents: 49000, currency: 'EUR', dueAt: at(0), paidAt: at(0), status: 'PAID' },
  })
  await db.refund.create({ data: { paymentId: payment.id, amountCents: 1000, currency: 'EUR', requestId: randomUUID(), reason: 'GOODWILL' } })
  await db.enrollment.update({ where: { id: enrollment.id }, data: { orderId: order.id } })
  const appointment = await db.appointment.create({
    data: { enrollmentId: enrollment.id, doulaId: doula.id, startsAt: at(0), endsAt: at(1) },
  })
  await db.agendaNotice.create({ data: { userId, appointmentId: appointment.id, kind: 'BOOKED', forStart: at(0), expiresAt: at(1) } })

  const courseModule = await db.module.create({
    data: { slug: randomUUID(), position: Math.floor(Math.random() * 1_000_000_000) + 100 },
  })
  const weeklyMessage = await createWeeklyMessage(3)
  await db.consent.create({ data: { userId, type: 'HEALTH_DATA', textVersion: 'v1', grantedAt: at(0) } })
  await db.journey.create({ data: { userId, dueDate: at(0) } })
  await db.moduleProgress.create({ data: { userId, moduleId: courseModule.id } })
  await db.weeklyMessageDelivery.create({ data: { userId, weeklyMessageId: weeklyMessage.id, channel: 'EMAIL' } })
  const plan = await createPlan(userId), visit = await createVisit(userId)
  const share = { motherId: userId, doulaId: doula.id, enrollmentId: enrollment.id, grantedAt: at(0) }
  await db.notebookShare.createMany({ data: [{ ...share, planId: plan.id }, { ...share, visitId: visit.id }] })
  await createMessage({ motherId: userId, doulaId: doula.id, senderId: userId, text: 'Question' })
  await createMessage({ motherId: userId, doulaId: doula.id, senderId: doula.id, text: 'Réponse' })
  await db.conversation.create({ data: { motherId: userId, doulaId: doula.id, settledAt: at(0) } })
  await db.messageShare.create({ data: { motherId: userId, doulaId: doula.id, grantedAt: at(0) } })

  await db.accountNotice.create({ data: { userId, kind: 'DOULA_CHANGED', doulaId: doula.id, expiresAt: at(1) } })

  const call = { doulaId: doula.id, firstName: 'Test', email: mother.email, timezone: 'Europe/Paris' }
  await db.discoveryCall.create({ data: { ...call, userId, startsAt: at(1), endsAt: at(2) } })
  await db.discoveryCall.create({ data: { ...call, startsAt: at(2), endsAt: at(3) } }) // pris sans compte

  return { mother, doula, enrollment, order }
}
