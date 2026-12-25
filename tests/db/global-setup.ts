import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { Redis } from 'ioredis'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../prisma/generated/client'
import { getTestDatabaseUrl, getTestRedisUrl } from './database'

/** Crée la base de test si besoin, applique les vraies migrations, puis vide les tables et le Redis de test. */
export default async function setup(): Promise<void> {
  const url = getTestDatabaseUrl(process.env)

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  })

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  try {
    const tables = await db.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
        AND current_database() LIKE '%\\_test'`
    const names = tables.map(({ tablename }) => `"${tablename}"`).join(', ')
    await db.$executeRawUnsafe(`TRUNCATE ${names}`)
  }
  finally {
    await db.$disconnect()
  }

  const redis = new Redis(getTestRedisUrl(process.env))
  await redis.flushdb()
  redis.disconnect()
}
