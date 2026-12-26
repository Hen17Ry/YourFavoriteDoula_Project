import { afterAll, describe, expect, it } from 'vitest'
import { seedDatabase } from '../../prisma/seed-data'
import { db, disconnect } from './factories'

afterAll(disconnect)

const readSeed = async () => ({
  users: await db.user.findMany({
    where: { email: { in: ['admin', 'doula', 'maelle', 'noor', 'claire', 'ines', 'julie', 'camille', 'lina'].map(name => `${name}@example.com`) } },
    include: { journey: true, enrollments: true, doulaCohorts: { include: { sessions: true } } },
    orderBy: { email: 'asc' },
  }),
  offers: await db.offer.findMany({
    where: { slug: { in: ['programme-en-groupe', 'accompagnement-individuel'] } },
    include: { translations: true },
    orderBy: { slug: 'asc' },
  }),
  modules: await db.module.findMany({
    where: { position: { lte: 6 } },
    include: { translations: true },
    orderBy: { position: 'asc' },
  }),
})

describe('seedDatabase', () => {
  it('donne le même résultat lancé deux fois, avec des contenus en brouillon', async () => {
    await seedDatabase(db)
    const first = await readSeed()
    await seedDatabase(db, new Date(Date.now() + 60_000))
    expect(await readSeed()).toEqual(first)

    expect(first.users).toHaveLength(9)
    expect(first.users.filter(({ role }) => role === 'ADMIN')).toHaveLength(1)
    expect(new Set(first.users.filter(({ role }) => role === 'DOULA').map(({ timezone }) => timezone)).size).toBe(3)
    expect(first.offers.map(offer => offer.priceCents)).toEqual([49000, 14900])
    expect(first.users.flatMap(user => user.doulaCohorts).map(cohort => cohort.capacity)).toEqual([12])
    expect(first.modules).toHaveLength(6)
    for (const { translations } of first.modules) {
      expect(translations).toMatchObject([{ body: expect.stringContaining('À VALIDER'), publishedAt: null, reviewerName: null, isHealthContent: true }])
    }
  })
})
