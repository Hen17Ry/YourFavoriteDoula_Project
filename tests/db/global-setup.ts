import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { Redis } from 'ioredis'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../prisma/generated/client'
import { prepareContents } from '../../server/utils/contents/start'
import { getTestDatabaseUrl, getTestRedisUrl } from './database'

/** Vide la base de test, applique les vraies migrations, puis vide le Redis de test. */
export default async function setup(): Promise<void> {
  const url = getTestDatabaseUrl(process.env)

  // Avant les migrations : une nouvelle migration ne doit pas buter sur les restes des tests d'hier
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  try {
    const tables = await db.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
        AND current_database() LIKE '%\\_test'`
    const names = tables.map(({ tablename }) => `"${tablename}"`).join(', ')
    if (names) {
      // Les journaux refusent d'être vidés : leur protection est levée ici, dans cette transaction et sur la base de test seulement
      const journals = tables.filter(({ tablename }) => ['admin_events', 'sale_events'].includes(tablename))
      const guard = (state: string) => journals.map(({ tablename }) => db.$executeRawUnsafe(`ALTER TABLE "${tablename}" ${state} TRIGGER USER`))
      await db.$transaction([
        ...guard('DISABLE'),
        db.$executeRawUnsafe(`TRUNCATE ${names}`),
        ...guard('ENABLE'),
      ])
    }
  }
  finally {
    await db.$disconnect()
  }

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  })

  // Comme sur un site neuf : les contenus de départ, en brouillon
  const site = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  await prepareContents(site)
  await site.$disconnect()

  const redis = new Redis(getTestRedisUrl(process.env))
  await redis.flushdb()
  redis.disconnect()
}
