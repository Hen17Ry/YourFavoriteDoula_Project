import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../prisma/generated/client'
import { Redis } from 'ioredis'
import type { NewCall } from '../../server/utils/calls'
import { sealMessage, sealNote } from '../../server/utils/message-crypto'
import { SAMPLE } from '../../prisma/seed-modules'
import { MODULE_SLUGS } from '../../shared/utils/program'
import type { Answer, VisitBody } from '../../shared/utils/notebook'
import type { ModuleSlug } from '../../shared/utils/program'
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

/** Un message comme le site l'écrit : chiffré, lié à sa place. */
export const createMessage = ({ text = 'Test', id = randomUUID(), ...row }: { motherId: string, doulaId: string, senderId: string, text?: string, id?: string, createdAt?: Date, readAt?: Date }) =>
  db.message.create({ data: { id, ...row, sendId: randomUUID(), ...sealMessage(text, { id, motherId: row.motherId, doulaId: row.doulaId }) } })

/** Un plan et un rendez-vous médical comme le site les écrit : chiffrés, liés à leur mère. */
export async function createPlan(userId: string, text = 'Test', type: 'BIRTH' | 'POSTPARTUM' = 'BIRTH') {
  const id = randomUUID(), answer: Answer = { promptId: 'presence', number: 1, theme: 'Thème', prompt: 'Une question ?', short: 'Court', format: 'text', rev: randomUUID(), at: at(0).toISOString(), state: 'answered', picks: [], text, people: [] }
  return db.plan.create({ data: { id, userId, type, ...sealNote({ answers: { presence: answer } }, { table: 'plan', id, userId }) } })
}
export async function createVisit(userId: string, text = 'Test', startsAt: Date | null = null) {
  const id = randomUUID(), body: VisitBody = { kind: text, place: text, questions: [{ id: randomUUID(), text, state: 'todo', answer: text }], notes: text, tasks: [{ id: randomUUID(), text, done: false }] }
  return db.medicalVisit.create({ data: { id, userId, startsAt, timezone: 'Europe/Paris', revision: randomUUID(), ...sealNote(body, { table: 'visit', id, userId }) } })
}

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
    sessions: { create: Array.from({ length: 6 }, (_, week) => ({ ...time(week), position: week + 1, title: `Séance ${week + 1}`, meetingUrl: 'https://visio.example.com/secret' })) },
  } })
}

let doneCalls = 0
/** Un appel découverte déjà noté « fait ». Une heure chacun : deux appels tirés au hasard finissaient par se chevaucher. */
export const createDoneCall = async (doulaId: string, { email = `${randomUUID()}@example.com`, userId }: { email?: string, userId?: string } = {}) => {
  const start = Date.now() - 86_400_000 - ++doneCalls * 3_600_000
  return db.discoveryCall.create({ data: { doulaId, email, userId, firstName: 'Nina', timezone: 'Europe/Paris', status: 'COMPLETED', startsAt: new Date(start), endsAt: new Date(start + 1_200_000) } })
}

export const createSoloOffer = (priceCents = 49000) => db.offer.create({ data: { slug: randomUUID(), type: 'INDIVIDUAL', priceCents, includedAppointments: 5, isActive: true, translations: { create: { locale: 'FR', name: 'Accompagnement individuel', description: 'Cinq rendez-vous.' } } } })

const MODULE_TITLES: Record<string, string> = { 'preparer-l-apres': 'Préparer l\'après', 'le-corps-qui-recupere': 'Le corps qui récupère', 'nourrir-bebe': 'Nourrir bébé', 'sommeil-et-organisation': 'Sommeil et organisation', 'emotions-et-entourage': 'Émotions et entourage', 'place-du-partenaire': 'Place du partenaire' }
/** Les six modules, avec leurs textes d'exemple. Partagés par tous les tests : ne pas les modifier sans remettre. */
export async function ensureModules() {
  await db.module.createMany({ data: MODULE_SLUGS.map((slug, index) => ({ slug, position: index + 1 })), skipDuplicates: true })
  const modules = await db.module.findMany({ where: { slug: { in: MODULE_SLUGS } } })
  await db.moduleTranslation.createMany({ data: modules.map(({ id, slug }) => ({ moduleId: id, locale: 'FR' as const, title: MODULE_TITLES[slug]!, ...SAMPLE })), skipDuplicates: true })
  return new Map(modules.map(({ slug, id }) => [slug as ModuleSlug, id]))
}

interface AccessOptions { type?: 'GROUP' | 'INDIVIDUAL', doulaId?: string, firstSession?: Date, status?: 'ACTIVE' | 'SUSPENDED' | 'ENDED', startsAt?: Date, endsAt?: Date, includesProgram?: boolean }
/** Un accès au programme. En groupe : six séances, une par semaine, à partir de `firstSession`. */
export async function giveProgram(userId: string, { type = 'INDIVIDUAL', firstSession = new Date(Date.now() + 86_400_000), doulaId, status = 'ACTIVE', startsAt = new Date(Date.now() - 86_400_000), endsAt = new Date(Date.now() + 90 * 86_400_000), includesProgram = true }: AccessOptions = {}) {
  await ensureModules()
  const id = doulaId ?? (await db.user.update({ where: { id: (await createUser('DOULA')).id }, data: { firstName: 'Awa' } })).id
  const offer = await db.offer.create({ data: { slug: randomUUID(), type, priceCents: 14900, includesProgram, translations: { create: { locale: 'FR', name: 'Programme', description: 'Test' } } } })
  const week = (n: number, hours = 0) => new Date(firstSession.getTime() + n * 7 * 86_400_000 + hours * 3_600_000)
  const cohort = type === 'GROUP'
    ? await db.cohort.create({ data: { offerId: offer.id, doulaId: id, name: 'Groupe du mardi', capacity: 12, startsAt: week(0), endsAt: week(5, 1), sessions: { create: [0, 1, 2, 3, 4, 5].map(n => ({ position: n + 1, title: `Séance ${n + 1}`, startsAt: week(n), endsAt: week(n, 1), meetingUrl: 'https://visio.example.com/secret' })) } } })
    : null
  const enrollment = await db.enrollment.create({ data: { userId, offerId: offer.id, doulaId: id, cohortId: cohort?.id, status, startsAt, endsAt } })
  return { enrollment, cohort, offer, doulaId: id }
}

/** Un appel réservé par une mère dont l'adresse est confirmée. `email` : le sien, sauf si le test en choisit un autre. */
export async function newCall(startsAt: Date, data: Partial<NewCall> = {}): Promise<NewCall> {
  const mother = data.userId ? await db.user.findUniqueOrThrow({ where: { id: data.userId } }) : await createUser()
  return { firstName: 'Nina', email: mother.email, channel: 'VIDEO', phone: null, timezone: 'America/Toronto', userId: mother.id, startsAt, ...data }
}
