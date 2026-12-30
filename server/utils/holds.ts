import type { Redis } from 'ioredis'
import type { Agenda } from './slots'

/**
 * Créneaux gardés pendant qu'une personne confirme son adresse. Dans Redis seulement : ni prénom, ni adresse lisible, et rien chez la
 * doula ni chez l'administrateur. Une heure gardée compte partout comme une heure prise, puis se libère toute seule.
 */
export const CALL_HOLD_MINUTES = 15
/** Heures gardées en même temps, pour une même adresse e-mail et pour une même origine. */
export const MAX_HOLDS = { email: 2, ip: 5 } as const

const KEY = 'call-holds'
export interface Hold {
  id: string
  doulaId: string
  startsAt: number
  minutes: number
  /** Empreintes, jamais les valeurs. */
  email: string
  ip: string
  browser: string
  until: number
}

export async function listHolds(redis: Redis, now: Date): Promise<Hold[]> {
  return (await redis.zrangebyscore(KEY, `(${now.getTime()}`, '+inf')).map(member => JSON.parse(member) as Hold)
}

/** Les heures gardées chez une doula, comme des appels. `except` : celle qu'on est en train de confirmer. */
export const toBusy = (holds: Hold[], doulaId: string, except?: string): Agenda['busy'] =>
  holds.filter(hold => hold.doulaId === doulaId && hold.id !== except).map(({ startsAt, minutes }) => ({ startsAt: new Date(startsAt), endsAt: new Date(startsAt + minutes * 60_000), isCall: true }))

export const readHeld = async (redis: Redis, doulaId: string, now: Date, except?: string) => toBusy(await listHolds(redis, now), doulaId, except)

/** À appeler sous le verrou des heures gardées. `gone` : celles que la nouvelle remplace. */
export async function writeHold(redis: Redis, hold: Hold, gone: Hold[], now: Date): Promise<void> {
  const write = redis.multi().zremrangebyscore(KEY, '-inf', now.getTime())
  for (const old of gone) write.zrem(KEY, JSON.stringify(old))
  await write.zadd(KEY, hold.until, JSON.stringify(hold)).pexpire(KEY, CALL_HOLD_MINUTES * 60_000).exec()
}

export async function dropHold(redis: Redis, id: string, now = new Date()): Promise<void> {
  const hold = (await listHolds(redis, now)).find(item => item.id === id)
  if (hold) await redis.zrem(KEY, JSON.stringify(hold))
}
