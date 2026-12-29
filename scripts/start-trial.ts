import 'dotenv/config'
import { execFileSync, spawn } from 'node:child_process'
import { PrismaPg } from '@prisma/adapter-pg'
import { Redis } from 'ioredis'
import { PrismaClient } from '../prisma/generated/client'
import { assertSeedAllowed } from '../prisma/seed-data'
import { getTrialEnv } from './trial-env'

const HOUR = 3_600_000

/**
 * Le site et ses e-mails sur une base à part, pour les tests à la main : pnpm essai. Votre base n'est jamais ouverte.
 * --neuf : repart des données de départ. --stripe : garde le bac à sable écrit dans .env, au lieu du paiement simulé.
 */
async function main() {
  const own = assertSeedAllowed(process.env), env = getTrialEnv(process.env, process.argv.includes('--stripe'))
  const name = new URL(env.DATABASE_URL).pathname.slice(1)
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: own }) })
  const exists = async () => (await db.$queryRaw<unknown[]>`select 1 from pg_database where datname = ${name}`).length > 0
  // Le nom vient de getTrialEnv(), qui n'accepte que des lettres et la fin « _essai »
  if (process.argv.includes('--neuf') && await exists()) await db.$executeRawUnsafe(`DROP DATABASE "${name}"`)
  const isNew = !await exists()
  if (isNew) await db.$executeRawUnsafe(`CREATE DATABASE "${name}"`)
  await db.$disconnect()

  const run = (...args: string[]) => execFileSync('pnpm', args, { env, stdio: ['ignore', 'ignore', 'inherit'] })
  run('db:migrate')
  if (isNew) {
    // Les anciennes connexions et limites n'ont plus de compte
    const redis = new Redis(env.REDIS_URL)
    await redis.flushdb()
    redis.disconnect()
    run('db:seed')
    run('contents:prepare')
    await addPastCalls(env.DATABASE_URL)
  }
  console.info(`\nBase d'essai ${isNew ? 'neuve' : 'reprise'}. Site : http://127.0.0.1:3000 · E-mails : http://127.0.0.1:8025\n`)
  const local = spawn('pnpm', ['local'], { env, stdio: 'inherit' })
  local.on('exit', code => process.exit(code ?? 0))
  // Ctrl+C arrive aussi à « pnpm local », qui arrête tout : on l'attend
  process.on('SIGINT', () => {})
  process.on('SIGTERM', () => local.kill('SIGTERM'))
}

/** Trois appels d'hier avec Awa, à noter « fait » : sans eux, il faudrait attendre un vrai jour pour envoyer une proposition. */
async function addPastCalls(url: string) {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
  const { id: doulaId } = await db.user.findUniqueOrThrow({ where: { email: 'doula@example.com' } })
  for (const [index, name] of ['Zoé', 'Léa', 'Nina'].entries()) {
    const startsAt = new Date(Date.now() - (24 + index) * HOUR)
    await db.discoveryCall.create({ data: {
      doulaId, firstName: name, email: `${name.normalize('NFD').replace(/\W/g, '').toLowerCase()}@example.com`, timezone: 'Europe/Paris', startsAt, endsAt: new Date(startsAt.getTime() + HOUR / 3),
    } })
  }
  await db.$disconnect()
}

main().catch((error: unknown) => {
  const inUse = error instanceof Error && error.message.includes('is being accessed')
  console.error(inUse ? 'La base d\'essai est encore ouverte : arrêtez « pnpm essai » (Ctrl+C), puis recommencez.' : error instanceof Error ? error.name : 'Échec')
  process.exit(1)
})
