import type { Redis } from 'ioredis'
import { CALL_HOLD_MINUTES } from './holds'
import type { HeldCall } from './signup'

export interface Waiting { call: HeldCall, timezone: string }

/** Une heure que la mère doit encore confirmer dans son espace. Dans Redis, le temps que l'heure reste gardée. */
const key = (userId: string) => `call-waiting:${userId}`
export const keepWaiting = (redis: Redis, userId: string, waiting: Waiting) => redis.set(key(userId), JSON.stringify(waiting), 'PX', CALL_HOLD_MINUTES * 60_000)
export async function readWaiting(redis: Redis, userId: string): Promise<Waiting | null> {
  const value = await redis.get(key(userId))
  return value ? JSON.parse(value) as Waiting : null
}

/** Reprend la demande une seule fois, et seulement si c'est bien celle que l'écran a montrée. */
export async function takeWaiting(redis: Redis, userId: string, holdId: string): Promise<Waiting | null> {
  const waiting = await readWaiting(redis, userId)
  return waiting?.call.holdId === holdId && await redis.del(key(userId)) === 1 ? waiting : null
}
/** Le compte s'efface : la demande aussi. */
export const forgetWaiting = (redis: Redis, userId: string) => redis.del(key(userId))
