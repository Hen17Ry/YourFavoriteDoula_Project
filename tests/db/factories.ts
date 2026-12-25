import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../prisma/generated/client'
import { Redis } from 'ioredis'
import { getTestDatabaseUrl, getTestRedisUrl } from './database'

export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: getTestDatabaseUrl(process.env) }),
})

export const redis = new Redis(getTestRedisUrl(process.env))

export async function disconnect(): Promise<void> {
  redis.disconnect()
  await db.$disconnect()
}

/** Heure fixe, pour des tests reproductibles : at(1.5) = 10 h 30. */
export const at = (hours: number) => new Date(Date.UTC(2027, 0, 11, 9) + hours * 60 * 60 * 1000)

// Chaque test crée ses propres lignes : les fichiers peuvent tourner en parallèle.
export const createUser = (role: 'MOTHER' | 'DOULA' | 'ADMIN' = 'MOTHER') =>
  db.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      firstName: 'Test',
      role,
      country: 'FR',
      timezone: 'Europe/Paris',
    },
  })

export const createOffer = (type: 'GROUP' | 'INDIVIDUAL' = 'INDIVIDUAL') =>
  db.offer.create({ data: { slug: randomUUID(), type, priceCents: 49000 } })

export async function createCohort() {
  const offer = await createOffer('GROUP')
  const doula = await createUser('DOULA')
  return db.cohort.create({
    data: { offerId: offer.id, doulaId: doula.id, name: 'Test', capacity: 12, startsAt: at(0), endsAt: at(1) },
  })
}

export async function createOrder(userId?: string, cohortId?: string) {
  const offer = await createOffer()
  return db.order.create({
    data: {
      userId,
      cohortId,
      offerId: offer.id,
      totalCents: 49000,
      currency: 'EUR',
      termsVersion: 'test',
      termsAcceptedAt: at(0),
    },
  })
}

export async function createEnrollment(includedAppointments = 5) {
  const mother = await createUser()
  const doula = await createUser('DOULA')
  const offer = await createOffer()
  const enrollment = await db.enrollment.create({
    data: { userId: mother.id, offerId: offer.id, includedAppointments, startsAt: at(0), endsAt: at(9000) },
  })
  return { mother, doula, offer, enrollment }
}

export const createWeeklyMessage = (week: number) =>
  db.weeklyMessage.upsert({
    where: { stage_week: { stage: 'POSTPARTUM', week } },
    update: {},
    create: { stage: 'POSTPARTUM', week },
  })
