import type { Redis } from 'ioredis'
import type { UserRole } from '../../prisma/generated/client'
import { randomToken, sha256 } from './crypto'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** `setup` : double authentification à activer ; `verify` : code à donner ; `full` : connectée. */
export type SessionStage = 'setup' | 'verify' | 'full'

export interface Session {
  userId: string
  role: UserRole
  stage: SessionStage
  /** Dernière preuve d'identité complète, en millisecondes. */
  loginAt: number
  expiresAt: number
  seenAt: number
  device: Device
}

/** Type d'appareil, sans version ni modèle : assez pour se reconnaître, trop peu pour suivre quelqu'un. */
export type Device = 'iphone' | 'ipad' | 'android' | 'windows' | 'mac' | 'linux' | 'other'

export function getDevice(userAgent = ''): Device {
  if (/iPhone/.test(userAgent)) return 'iphone'
  if (/iPad/.test(userAgent)) return 'ipad'
  if (/Android/.test(userAgent)) return 'android'
  if (/Windows/.test(userAgent)) return 'windows'
  if (/Macintosh/.test(userAgent)) return 'mac'
  return /Linux|CrOS/.test(userAgent) ? 'linux' : 'other'
}

/** Durées décidées avec la cliente. Avant la double authentification : 15 minutes, sans accès. */
export function getSessionDurations(role: UserRole, stage: SessionStage): { idle: number, total: number } {
  if (stage !== 'full') return { idle: 15 * MINUTE, total: 15 * MINUTE }
  return role === 'MOTHER' ? { idle: 30 * DAY, total: 90 * DAY } : { idle: HOUR, total: 12 * HOUR }
}

const sessionKey = (token: string) => `session:${sha256(token)}`
/** Désigne une session dans la base, sans permettre de l'ouvrir. */
export const getSessionId = (token: string) => sha256(token)
export async function isSessionOpen(redis: Redis, userId: string, sessionId: string): Promise<boolean> {
  const value = await redis.get(`session:${sessionId}`)
  if (!value) return false
  const session = JSON.parse(value) as Session
  return session.userId === userId && session.stage === 'full' && session.expiresAt > Date.now()
}
const userKey = (userId: string) => `user-sessions:${userId}`
/** Pour désigner une session à l'écran. Ne permet pas de retrouver le cookie. */
const publicId = (key: string) => sha256(key).slice(0, 16)

/** Crée une session avec un nouvel identifiant, et supprime l'ancienne dans la même opération. */
export async function createSession(
  redis: Redis,
  { userId, role, stage, device = 'other', expiresAt, loginAt }: Pick<Session, 'userId' | 'role' | 'stage'> & { device?: Device, expiresAt?: number, loginAt?: number },
  previousToken?: string,
): Promise<{ token: string, maxAge: number }> {
  const token = randomToken()
  const now = Date.now()
  const durations = getSessionDurations(role, stage)
  // Une identité confirmée en cours de session ne prolonge pas sa durée totale.
  const total = Math.min(durations.total, (expiresAt ?? Infinity) - now)
  const idle = Math.max(1, Math.min(durations.idle, total))
  const session: Session = { userId, role, stage, loginAt: loginAt ?? now, expiresAt: now + total, seenAt: now, device }

  const transaction = redis.multi()
    .set(sessionKey(token), JSON.stringify(session), 'PX', idle)
    .zremrangebyscore(userKey(userId), '-inf', now)
    .zadd(userKey(userId), session.expiresAt, sessionKey(token))
    .pexpire(userKey(userId), 90 * DAY)
  if (previousToken) transaction.del(sessionKey(previousToken))
  const results = await transaction.exec()
  const failure = results ? results.find(([error]) => error)?.[0] : new Error('Session non créée')
  if (failure) throw failure

  return { token, maxAge: Math.floor(total / 1000) }
}

/** Lit une session et repousse son délai d'inactivité, sans dépasser sa durée totale. */
export async function readSession(redis: Redis, token: string): Promise<Session | null> {
  const value = await redis.get(sessionKey(token))
  if (!value) return null
  const session = JSON.parse(value) as Session
  const left = session.expiresAt - Date.now()
  if (left <= 0) {
    await redis.del(sessionKey(token))
    return null
  }
  // Sans effet si la session vient d'être supprimée : elle ne peut pas revenir.
  const idle = Math.min(left, getSessionDurations(session.role, session.stage).idle)
  await redis.set(sessionKey(token), JSON.stringify({ ...session, seenAt: Date.now() }), 'PX', idle, 'XX')
  return session
}

export async function closeSession(redis: Redis, token: string): Promise<void> {
  await redis.del(sessionKey(token))
}

// En une seule opération : une session ouverte au même moment ne peut pas disparaître de la liste en restant valable.
const CLOSE_ALL = `
for _, key in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do
  local hash = string.sub(key, 9)
  redis.call('DEL', key, 'identity:' .. hash, 'mfa-setup:' .. hash)
end
redis.call('DEL', KEYS[1], KEYS[2])`

/** Coupe tous les appareils d'un compte, et annule tout ce qu'ils avaient commencé, dont un changement d'adresse. */
export async function closeAllSessions(redis: Redis, userId: string): Promise<void> {
  await redis.eval(CLOSE_ALL, 2, userKey(userId), `email-change:${userId}`)
}

const CLOSE_OTHERS = `
for _, key in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do
  if key ~= ARGV[1] then
    redis.call('DEL', key)
    redis.call('ZREM', KEYS[1], key)
  end
end
redis.call('DEL', KEYS[2])`

/** Coupe tous les appareils, sauf celui-ci, et annule un changement d'adresse que l'un d'eux aurait demandé. */
export async function closeOtherSessions(redis: Redis, userId: string, currentToken: string): Promise<void> {
  await redis.eval(CLOSE_OTHERS, 2, userKey(userId), `email-change:${userId}`, sessionKey(currentToken))
}

export interface OpenSession { id: string, device: Device, seenAt: string, current: boolean }

/** Sessions complètes du compte, la plus récente d'abord. Ni adresse IP, ni position. */
export async function listSessions(redis: Redis, userId: string, currentToken: string): Promise<OpenSession[]> {
  const keys = await redis.zrange(userKey(userId), 0, -1)
  if (!keys.length) return []
  const values = await redis.mget(keys)
  return keys.flatMap((key, i) => {
    const session = values[i] ? JSON.parse(values[i]) as Partial<Session> : null
    if (session?.stage !== 'full') return []
    // Une session ouverte avant l'étape 3F n'a ni appareil ni dernière activité.
    const seenAt = new Date(session.seenAt ?? session.loginAt!).toISOString()
    return [{ id: publicId(key), device: session.device ?? 'other' as const, seenAt, current: key === sessionKey(currentToken) }]
  }).sort((a, b) => Number(b.current) - Number(a.current) || b.seenAt.localeCompare(a.seenAt))
}

/** Ferme une session de ce compte. Renvoie false si elle n'est pas à lui, ou plus ouverte. */
export async function closeSessionById(redis: Redis, userId: string, id: string): Promise<boolean> {
  const key = (await redis.zrange(userKey(userId), 0, -1)).find(key => publicId(key) === id)
  if (!key) return false
  await redis.zrem(userKey(userId), key)
  return await redis.del(key) === 1
}
