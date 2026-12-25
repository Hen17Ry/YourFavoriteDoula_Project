import { CONSENT_VERSIONS } from '../shared/utils/consents'
import { getAccessEnd } from '../server/utils/enrollments'
import type { PrismaClient } from './generated/client'

const TO_VALIDATE = 'À VALIDER'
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

  const createUser = (email: string, firstName: string, role: 'MOTHER' | 'DOULA') =>
    db.user.upsert({
      where: { email },
      update: {},
      create: { email, firstName, role, country: 'FR', timezone: 'Europe/Paris' },
    })

  const doula = await createUser('doula@example.com', 'Awa', 'DOULA')
  // Du lundi au vendredi, 9 h à 12 h et 14 h à 17 h, à l'heure de Paris. Le lien visio est fictif.
  await db.doulaCalendar.upsert({
    where: { doulaId: doula.id },
    update: {},
    create: {
      doulaId: doula.id,
      meetingUrl: 'https://visio.example.com/appel',
      hours: { create: [1, 2, 3, 4, 5].flatMap(weekday => [{ weekday, startMinute: 540, endMinute: 720 }, { weekday, startMinute: 840, endMinute: 1020 }]) },
    },
  })
  const claire = await createUser('claire@example.com', 'Claire', 'MOTHER')
  const ines = await createUser('ines@example.com', 'Inès', 'MOTHER')
  const julie = await createUser('julie@example.com', 'Julie', 'MOTHER')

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
        translations: { create: { locale: 'FR', title, summary: TO_VALIDATE, body: TO_VALIDATE } },
      },
    })
  }

  for (const [index, user] of [claire, julie].entries()) {
    await db.enrollment.upsert({
      where: { id: seedId(10 + index) },
      update: {},
      create: {
        id: seedId(10 + index),
        userId: user.id,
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
  await db.enrollment.upsert({
    where: { id: seedId(20) },
    update: {},
    create: {
      id: seedId(20),
      userId: ines.id,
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
