import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { Redis } from 'ioredis'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../prisma/generated/client'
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
      // Le journal refuse d'être vidé : sa protection est levée ici, dans cette transaction et sur la base de test seulement
      const guard = (state: string) => db.$executeRawUnsafe(`ALTER TABLE "admin_events" ${state} TRIGGER USER`)
      const hasJournal = tables.some(({ tablename }) => tablename === 'admin_events')
      await db.$transaction([
        ...hasJournal ? [guard('DISABLE')] : [],
        db.$executeRawUnsafe(`TRUNCATE ${names}`),
        ...hasJournal ? [guard('ENABLE')] : [],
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

  const redis = new Redis(getTestRedisUrl(process.env))
  await redis.flushdb()
  redis.disconnect()
}
