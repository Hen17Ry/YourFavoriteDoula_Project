import { execFileSync, spawn } from 'node:child_process'
import { PrismaPg } from '@prisma/adapter-pg'
import { config } from 'dotenv'
import { Redis } from 'ioredis'
import { PrismaClient } from '../prisma/generated/client'
import { assertSeedAllowed } from '../prisma/seed-data'
import { getTrialEnv } from './trial-env'

const MINUTE = 60_000, HOUR = 60 * MINUTE

/**
 * Le site, ses e-mails et ses appels vidéo sur une base à part, pour les tests à la main : pnpm essai. Votre base n'est jamais ouverte.
 * --appel : prépare un rendez-vous qui commence dans cinq minutes. --neuf : repart des données de départ. --stripe : garde le bac à sable écrit dans .env, au lieu du paiement simulé.
 */
async function main() {
  // Base, Redis, e-mails et appels vidéo. Avant de lire .env : les clés des appels y sont créées la première fois
  execFileSync('pnpm', ['services:up'], { stdio: ['ignore', 'ignore', 'inherit'] })
  config({ quiet: true })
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
  if (process.argv.includes('--appel')) await addCallNow(env.DATABASE_URL)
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

/** Un rendez-vous d'Inès avec Awa, dont la salle est déjà ouverte. S'il y en a un en ce moment, on le garde. */
async function addCallNow(url: string) {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) }), now = Date.now()
  const enrollment = await db.enrollment.findFirst({ where: { user: { email: 'ines@example.com' }, doula: { email: 'doula@example.com' }, status: 'ACTIVE', endsAt: { gt: new Date(now) } }, select: { id: true, doulaId: true } })
  if (!enrollment) console.info('\nInès n\'a plus d\'accompagnement en cours : relancez avec --neuf --appel.')
  else {
    const startsAt = new Date(Math.floor(now / MINUTE) * MINUTE + 5 * MINUTE), endsAt = new Date(startsAt.getTime() + HOUR)
    const current = await db.appointment.findFirst({ where: { enrollmentId: enrollment.id, status: 'SCHEDULED', startsAt: { lt: endsAt }, endsAt: { gt: new Date(now + 10 * MINUTE) } }, select: { startsAt: true } })
    const free = current ?? await db.appointment.create({ data: { enrollmentId: enrollment.id, doulaId: enrollment.doulaId, startsAt, endsAt }, select: { startsAt: true } }).catch(() => null)
    console.info(free
      ? `\nRendez-vous d'Inès (ines@example.com) avec Awa (doula@example.com) à ${free.startsAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. La salle ouvre dix minutes avant.`
      : '\nAwa a déjà quelque chose à cette heure : terminez ou annulez ce rendez-vous, puis recommencez.')
  }
  await db.$disconnect()
}

main().catch((error: unknown) => {
  const inUse = error instanceof Error && error.message.includes('is being accessed')
  console.error(inUse ? 'La base d\'essai est encore ouverte : arrêtez « pnpm essai » (Ctrl+C), puis recommencez.' : error instanceof Error ? error.name : 'Échec')
  process.exit(1)
})
