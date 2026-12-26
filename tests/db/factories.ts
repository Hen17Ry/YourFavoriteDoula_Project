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
      staffStatus: role === 'MOTHER' ? null : 'ACTIVE',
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
    data: { userId: mother.id, offerId: offer.id, doulaId: doula.id, includedAppointments, startsAt: at(0), endsAt: at(9000) },
  })
  return { mother, doula, offer, enrollment }
}

export const createWeeklyMessage = (week: number) =>
  db.weeklyMessage.upsert({
    where: { stage_week: { stage: 'POSTPARTUM', week } },
    update: {},
    create: { stage: 'POSTPARTUM', week },
  })

/** Une doula à Paris qui reçoit tous les jours de 9 h à 12 h. */
export async function createCallDoula(settings: { maxPerDay?: number, breakMinutes?: number } = {}) {
  const doula = await createUser('DOULA')
  await db.doulaCalendar.create({
    data: {
      doulaId: doula.id, meetingUrl: 'https://visio.example.com/appel', readyAt: new Date(), maxPerDay: 20, ...settings,
      hours: { create: [1, 2, 3, 4, 5, 6, 7].map(weekday => ({ weekday, startMinute: 9 * 60, endMinute: 12 * 60 })) },
    },
  })
  return doula
}

/** Un groupe ouvert, avec ses six séances à venir, confié à une doula qui reçoit déjà des appels. */
export async function createOpenCohort({ capacity = 12, doulaId, priceCents = 14900 }: { capacity?: number, doulaId?: string, priceCents?: number } = {}) {
  const offer = await db.offer.create({ data: { slug: randomUUID(), type: 'GROUP', priceCents, isActive: true, translations: { create: { locale: 'FR', name: 'Accompagnement en groupe', description: 'Six séances.' } } } })
  // Une heure au hasard, dans dix ans : les groupes de deux tests ne se croisent jamais
  const pick = () => Date.now() + 3650 * 86_400_000 + Math.floor(Math.random() * 1e6) * 60_000 * 7
  // Jamais autour du 23 avril : c'est la date témoin que « rights.api.spec.ts » cherche sur les pages de l'administrateur
  const isWitness = (from: number) => Array.from({ length: 6 }, (_, week) => new Date(from + week * 7 * 86_400_000)).some(day => day.getUTCMonth() === 3 && Math.abs(day.getUTCDate() - 23) <= 1)
  let start = pick()
  while (isWitness(start)) start = pick()
  const time = (week: number) => ({ startsAt: new Date(start + week * 7 * 86_400_000), endsAt: new Date(start + week * 7 * 86_400_000 + 3_600_000) })
  const id = doulaId ?? (await createCallDoula()).id
  return db.cohort.create({ data: {
    offerId: offer.id, doulaId: id, name: 'Groupe du test', capacity, status: 'OPEN', startsAt: time(0).startsAt, endsAt: time(5).endsAt,
    sessions: { create: Array.from({ length: 6 }, (_, week) => ({ ...time(week), title: `Séance ${week + 1}`, meetingUrl: 'https://visio.example.com/secret' })) },
  } })
}

/** Un appel découverte déjà noté « fait ». */
export const createDoneCall = async (doulaId: string, { email = `${randomUUID()}@example.com`, userId }: { email?: string, userId?: string } = {}) => {
  const start = Date.now() - 86_400_000 - Math.floor(Math.random() * 3e5) * 60_000
  return db.discoveryCall.create({ data: { doulaId, email, userId, firstName: 'Nina', timezone: 'Europe/Paris', status: 'COMPLETED', startsAt: new Date(start), endsAt: new Date(start + 1_200_000) } })
}

export const createSoloOffer = (priceCents = 49000) => db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents, includedAppointments: 5, isActive: true, translations: { create: { locale: 'FR', name: 'Accompagnement individuel', description: 'Cinq rendez-vous.' } } } })
