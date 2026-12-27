import { prepareContents } from '../server/utils/contents/start'
import { CONSENT_VERSIONS } from '../shared/utils/consents'
import { getAccessEnd } from '../server/utils/enrollments'
import { sealMessage } from '../server/utils/message-crypto'
import type { PrismaClient, UserRole } from './generated/client'
import { SAMPLE, TO_VALIDATE } from './seed-modules'
import { seedWeekly } from './seed-weekly'

const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60 * 1000

const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]']

/** Le seed ne tourne que sur une base locale, jamais en production. */
export function assertSeedAllowed(env: Record<string, string | undefined>): string {
  if (env.NODE_ENV === 'production') {
    throw new Error('Seed refusé : NODE_ENV vaut « production ».')
  }
  if (!env.DATABASE_URL) {
    throw new Error('Seed refusé : DATABASE_URL est manquante.')
  }
  if (!LOCAL_HOSTS.includes(new URL(env.DATABASE_URL).hostname)) {
    throw new Error('Seed refusé : la base n\'est pas sur cette machine.')
  }
  return env.DATABASE_URL
}

/** Identifiant fixe, pour retrouver la même ligne à chaque lancement. */
const seedId = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`

const MODULES = [
  { slug: 'preparer-l-apres', title: 'Préparer l\'après' },
  { slug: 'le-corps-qui-recupere', title: 'Le corps qui récupère' },
  { slug: 'nourrir-bebe', title: 'Nourrir bébé' },
  { slug: 'sommeil-et-organisation', title: 'Sommeil et organisation' },
  { slug: 'emotions-et-entourage', title: 'Émotions et entourage' },
  { slug: 'place-du-partenaire', title: 'Place du partenaire' },
]

/**
 * Relançable : chaque ligne est créée une seule fois, puis laissée telle quelle.
 * Tout est fictif, et les contenus restent des brouillons.
 */
export async function seedDatabase(db: PrismaClient, now = new Date()): Promise<void> {
  const inDays = (days: number) => new Date(now.getTime() + days * DAY)

  const createUser = (email: string, firstName: string, role: UserRole = 'MOTHER', country = 'FR', timezone = 'Europe/Paris') =>
    db.user.upsert({
      where: { email },
      update: {},
      create: { email, firstName, role, staffStatus: role === 'MOTHER' ? null : 'ACTIVE', country, timezone },
    })
  // Du lundi au vendredi, 9 h à 12 h et 14 h à 17 h, à l'heure de chacune. Les liens visio sont fictifs.
  const openCalendar = (doulaId: string, room: string) => db.doulaCalendar.upsert({
    where: { doulaId },
    update: {},
    create: {
      doulaId,
      meetingUrl: `https://visio.example.com/${room}`,
      readyAt: now,
      hours: { create: [1, 2, 3, 4, 5].flatMap(weekday => [{ weekday, startMinute: 540, endMinute: 720 }, { weekday, startMinute: 840, endMinute: 1020 }]) },
    },
  })

  // En production, le premier administrateur se crée avec « pnpm admin:create », jamais ici.
  await createUser('admin@example.com', 'Sofia', 'ADMIN', 'CH', 'Europe/Zurich')
  const doula = await createUser('doula@example.com', 'Awa', 'DOULA')
  const maelle = await createUser('maelle@example.com', 'Maëlle', 'DOULA', 'CA', 'America/Toronto')
  const noor = await createUser('noor@example.com', 'Noor', 'DOULA', 'RE', 'Indian/Reunion')
  await openCalendar(doula.id, 'appel')
  await openCalendar(maelle.id, 'maelle')
  await openCalendar(noor.id, 'noor')
  const claire = await createUser('claire@example.com', 'Claire')
  const ines = await createUser('ines@example.com', 'Inès')
  const julie = await createUser('julie@example.com', 'Julie')
  const camille = await createUser('camille@example.com', 'Camille', 'MOTHER', 'CA', 'America/Toronto')
  const lina = await createUser('lina@example.com', 'Lina', 'MOTHER', 'RE', 'Indian/Reunion')

  const journeys = [
    { userId: claire.id, dueDate: inDays(60) }, // enceinte
    { userId: ines.id, dueDate: inDays(-33), birthDate: inDays(-35) }, // après la naissance
    { userId: julie.id, dueDate: inDays(90), pausedAt: now }, // parcours en pause
  ]
  for (const journey of journeys) {
    await db.journey.upsert({ where: { userId: journey.userId }, update: {}, create: journey })
    // Une date n'existe jamais sans accord. Un accord retiré à la main pendant un essai n'est pas remis.
    const { userId } = journey
    if (!await db.consent.count({ where: { userId, type: 'HEALTH_DATA' } })) {
      await db.consent.create({ data: { userId, type: 'HEALTH_DATA', textVersion: CONSENT_VERSIONS.HEALTH_DATA, grantedAt: now } })
    }
  }

  const groupOffer = await db.offer.upsert({
    where: { slug: 'programme-en-groupe' },
    update: {},
    create: {
      slug: 'programme-en-groupe',
      type: 'GROUP',
      priceCents: 14900,
      isActive: true,
      translations: {
        create: {
          locale: 'FR',
          name: 'Programme en groupe',
          description: '6 séances, 6 modules et questions écrites, en petit groupe.',
        },
      },
    },
  })
  const individualOffer = await db.offer.upsert({
    where: { slug: 'accompagnement-individuel' },
    update: {},
    create: {
      slug: 'accompagnement-individuel',
      type: 'INDIVIDUAL',
      priceCents: 49000,
      includedAppointments: 5,
      isActive: true,
      translations: {
        create: {
          locale: 'FR',
          name: 'Accompagnement individuel',
          description: '5 rendez-vous de 1 h 30 et tout le programme.',
        },
      },
    },
  })

  // Six séances de 1 h 30, une par semaine.
  const sessionStarts = MODULES.map((_, index) => inDays(14 + index * 7))
  const sessionEnd = (start: Date) => new Date(start.getTime() + 90 * MINUTE)
  const cohort = await db.cohort.upsert({
    where: { id: seedId(1) },
    update: {},
    create: {
      id: seedId(1),
      offerId: groupOffer.id,
      doulaId: doula.id,
      name: 'Groupe de test',
      capacity: 12,
      startsAt: inDays(14),
      endsAt: sessionEnd(inDays(14 + 5 * 7)),
      status: 'OPEN',
      sessions: {
        create: sessionStarts.map((startsAt, index) => ({
          position: index + 1,
          meetingUrl: 'https://visio.example.com/groupe-de-test',
          title: `Séance ${index + 1} : ${MODULES[index]?.title}`,
          startsAt,
          endsAt: sessionEnd(startsAt),
        })),
      },
    },
  })

  for (const [index, { slug, title }] of MODULES.entries()) {
    await db.module.upsert({
      where: { slug },
      update: {},
      create: {
        slug,
        position: index + 1,
        translations: { create: { locale: 'FR', title, ...SAMPLE } },
      },
    })
  }
  // Bases créées avant l'étape 7 : seulement les modules restés vides, jamais un texte écrit depuis
  await db.moduleTranslation.updateMany({ where: { summary: TO_VALIDATE, body: TO_VALIDATE, publishedAt: null }, data: SAMPLE })

  await seedWeekly(db)

  for (const [index, user] of [claire, julie].entries()) {
    await db.enrollment.upsert({
      where: { id: seedId(10 + index) },
      update: {},
      create: {
        id: seedId(10 + index),
        userId: user.id,
        doulaId: cohort.doulaId,
        offerId: groupOffer.id,
        cohortId: cohort.id,
        startsAt: now,
        endsAt: getAccessEnd({
          accessMonths: groupOffer.accessMonths,
          purchasedAt: now,
          cohortEndsAt: cohort.endsAt,
        }),
      },
    })
  }
  const alone = [{ user: ines, doulaId: doula.id }, { user: camille, doulaId: maelle.id }, { user: lina, doulaId: noor.id }]
  for (const [index, { user, doulaId }] of alone.entries()) {
    await db.enrollment.upsert({
      where: { id: seedId(20 + index) },
      update: {},
      create: {
        id: seedId(20 + index),
        userId: user.id,
        doulaId,
        offerId: individualOffer.id,
        includedAppointments: individualOffer.includedAppointments,
        startsAt: now,
        endsAt: getAccessEnd({
          accessMonths: individualOffer.accessMonths,
          purchasedAt: now,
          cohortEndsAt: null,
        }),
      },
    })
  }
  // Une base créée avant l'étape 8 n'a pas de lien visio sur ses séances de test
  await db.cohortSession.updateMany({ where: { cohortId: cohort.id, meetingUrl: null }, data: { meetingUrl: 'https://visio.example.com/groupe-de-test' } })
  // Deux échanges fictifs avec Awa : l'un attend une réponse, l'autre non
  const lines = [
    { mother: claire, isMother: true, hours: 30, text: 'Bonjour Awa ! Je prépare la chambre et je me demande par quoi commencer. Tu as une liste ?' },
    { mother: claire, isMother: false, hours: 26, text: 'Bonjour Claire ! Commence petit : un coin pour toi, avec de l’eau et une lampe douce. On en parle à la première séance.' },
    { mother: ines, isMother: true, hours: 20, text: 'Je voudrais réserver mon premier rendez-vous. Le matin me va mieux.' },
  ]
  for (const [index, { mother, isMother, hours, text }] of lines.entries()) {
    const place = { id: seedId(30 + index), motherId: mother.id, doulaId: doula.id }
    if (await db.message.count({ where: { id: place.id } })) continue
    const createdAt = new Date(now.getTime() - hours * 60 * MINUTE)
    await db.message.create({ data: { ...place, senderId: isMother ? mother.id : doula.id, sendId: seedId(40 + index), createdAt, readAt: index < 2 ? createdAt : null, ...sealMessage(text, place) } })
  }
  // En dernier : les modules écrits ci-dessus deviennent des contenus à relire
  await prepareContents(db)
}
