import { spawn } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getTestDatabaseUrl, getTestRedisUrl } from '../db/database'

/** Nuxt, joint seulement par Caddy et par les essais qui veulent se passer de lui. */
export const NUXT_PORT = 3100
/** Caddy : la seule adresse connue des navigateurs. Voir tests/e2e/Caddyfile. */
export const BASE = 'https://localhost:3443'

export const TEST_ROOMS = { LIVEKIT_URL: 'http://127.0.0.1:7890', LIVEKIT_PUBLIC_URL: 'wss://localhost:3443', LIVEKIT_API_KEY: 'cles_des_tests', LIVEKIT_API_SECRET: 'sans-secret-pour-les-tests-seulement-0123456789' }

export const TEST_FILES = join(tmpdir(), 'yourfavoritedoula-e2e')

/** Sans secret : elle ne signe que les événements écrits par les tests. */
export const TEST_MAIL_SECRET = `whsec_${Buffer.alloc(24, 5).toString('base64')}`

/** Serveur de test : jamais la base ni le Redis du développement. */
export function testServerEnv(port: number, appUrl = `http://127.0.0.1:${port}`): Record<string, string> {
  return {
    HOST: '127.0.0.1',
    PORT: String(port),
    APP_URL: appUrl,
    DATABASE_URL: getTestDatabaseUrl(process.env),
    REDIS_URL: getTestRedisUrl(process.env),
    // Fixe et sans secret : ces tests n'appellent jamais un vrai service de notification
    PUSH_KEY: Buffer.alloc(32, 9).toString('base64'),
    // Jamais les fichiers du développement
    FILES_DIR: TEST_FILES,
    // Caddy. Les serveurs lancés par startServer() n'en ont pas : le test écrit alors lui-même X-Forwarded-For.
    TRUSTED_PROXIES: '127.0.0.1',
    // Le LiveKit des tests : autres ports, clés fixes sans secret, et le même chemin que sur un vrai site, derrière Caddy
    ...TEST_ROOMS,
    // Le vrai service d'enregistrement, seulement pour « pnpm recording:test »
    RECORDING_DIR: process.env.TEST_RECORDING_DIR ?? '', RECORDING_HEALTH_URL: process.env.TEST_RECORDING_DIR ? 'http://127.0.0.1:7893' : '',
    // Jamais un vrai e-mail non plus. La signature des événements est fausse, et la même que dans mails.api.spec.ts
    MAIL_PROVIDER: 'smtp', RESEND_API_KEY: '', RESEND_WEBHOOK_SECRET: TEST_MAIL_SECRET,
    // Jamais Stripe ni ses clés, même si le .env de cette machine les contient : ces tests passent sans Internet
    PAYMENT_PROVIDER: '', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', REAL_PAYMENTS: '',
  }
}

/** Lance une copie du serveur construit, avec ses propres réglages, et garde tout ce qu'il écrit. */
export async function startServer(port: number, env: Record<string, string> = {}) {
  let output = ''
  const server = spawn('node', ['.output/server/index.mjs'], { env: { ...process.env, ...testServerEnv(port), ...env } })
  server.stdout.on('data', data => output += data)
  server.stderr.on('data', data => output += data)
  // Un test arrêté avant la fin ne laisse pas de serveur derrière lui.
  process.once('exit', () => server.kill('SIGKILL'))
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    // Sans ce contrôle, un ancien serveur resté sur ce port répondrait à la place du nouveau.
    if (server.exitCode !== null) throw new Error(`Le serveur s'est arrêté : ${output}`)
    if (output.includes('Listening') && await fetch(`${url}/logo/favicon-16.png`).then(r => r.ok, () => false)) break
    if (i > 100) throw new Error(`Le serveur ne démarre pas : ${output}`)
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return { url, output: () => output, stop: () => server.kill() }
}

export const startRedisRelay = () => startRelay(getTestRedisUrl(process.env))
export const startDatabaseRelay = () => startRelay(getTestDatabaseUrl(process.env))

/** Relais vers Redis ou PostgreSQL, pour simuler une coupure ou un blocage sans toucher au vrai service. */
async function startRelay(address: string) {
  const target = new URL(address)
  let mode: 'open' | 'cut' | 'frozen' = 'open'
  const sockets = new Set<ReturnType<typeof connect>>()
  const relay = createServer((client) => {
    if (mode === 'cut') return client.destroy()
    const redis = connect(Number(target.port), target.hostname)
    for (const socket of [client, redis]) {
      sockets.add(socket)
      socket.on('error', () => {})
      socket.on('close', () => [client, redis].forEach(s => sockets.delete(s.destroy())))
    }
    client.on('data', data => mode === 'open' && redis.write(data))
    redis.on('data', data => client.write(data))
  })
  await new Promise<void>(resolve => relay.listen(0, '127.0.0.1', resolve))
  return {
    url: Object.assign(new URL(address), { hostname: '127.0.0.1', port: String((relay.address() as AddressInfo).port) }).href,
    set(next: typeof mode) {
      mode = next
      if (next !== 'frozen') sockets.forEach(socket => socket.destroy())
    },
    stop: () => {
      sockets.forEach(socket => socket.destroy())
      relay.close()
    },
  }
}
