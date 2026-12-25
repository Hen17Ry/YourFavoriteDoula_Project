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
}

/** Durées décidées avec la cliente. Avant la double authentification : 15 minutes, sans accès. */
export function getSessionDurations(role: UserRole, stage: SessionStage): { idle: number, total: number } {
  if (stage !== 'full') return { idle: 15 * MINUTE, total: 15 * MINUTE }
  return role === 'MOTHER' ? { idle: 30 * DAY, total: 90 * DAY } : { idle: HOUR, total: 12 * HOUR }
}

const sessionKey = (token: string) => `session:${sha256(token)}`
const userKey = (userId: string) => `user-sessions:${userId}`

/** Crée une session avec un nouvel identifiant, et supprime l'ancienne dans la même opération. */
export async function createSession(
  redis: Redis,
  { userId, role, stage }: Pick<Session, 'userId' | 'role' | 'stage'>,
  previousToken?: string,
): Promise<{ token: string, maxAge: number }> {
  const token = randomToken()
  const now = Date.now()
  const { idle, total } = getSessionDurations(role, stage)
  const session: Session = { userId, role, stage, loginAt: now, expiresAt: now + total }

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
  await redis.pexpire(sessionKey(token), Math.min(left, getSessionDurations(session.role, session.stage).idle))
  return session
}

export async function closeSession(redis: Redis, token: string): Promise<void> {
  await redis.del(sessionKey(token))
}

// En une seule opération : une session ouverte au même moment ne peut pas disparaître de la liste en restant valable.
const CLOSE_ALL = `
for _, key in ipairs(redis.call('ZRANGE', KEYS[1], 0, -1)) do redis.call('DEL', key) end
redis.call('DEL', KEYS[1])`

/** Coupe tous les appareils d'un compte. */
export async function closeAllSessions(redis: Redis, userId: string): Promise<void> {
  await redis.eval(CLOSE_ALL, 1, userKey(userId))
}
