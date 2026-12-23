import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/client'
import { assertSeedAllowed, seedDatabase } from './seed-data'

async function main(): Promise<void> {
  const connectionString = assertSeedAllowed(process.env)
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
  try {
    await seedDatabase(db)
    console.log('Données de test prêtes.')
  }
  finally {
    await db.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Échec du seed')
  process.exit(1)
})
