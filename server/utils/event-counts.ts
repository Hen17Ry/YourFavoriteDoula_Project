import type { Redis } from 'ioredis'

/**
 * Des nombres pour le suivi technique : « 12 connexions refusées ». Jamais qui, ni d'où. Gardés un instant en mémoire, puis ajoutés dans Redis,
 * où le worker les lit pour Prometheus. Redis vidé : les compteurs repartent de zéro, ce que Prometheus sait lire.
 */
const COUNTS = 'metrics:events'
const waiting = new Map<string, number>()

export function countEvent(name: string): void {
  waiting.set(name, (waiting.get(name) ?? 0) + 1)
}

export async function flushCounts(redis: Redis): Promise<void> {
  const rows = [...waiting]
  if (!rows.length) return
  waiting.clear()
  try {
    const batch = redis.multi()
    for (const [name, n] of rows) batch.hincrby(COUNTS, name, n)
    await batch.exec()
  }
  catch {
    for (const [name, n] of rows) waiting.set(name, (waiting.get(name) ?? 0) + n)
  }
}

export const readCounts = async (redis: Redis): Promise<Record<string, number>> => Object.fromEntries(Object.entries(await redis.hgetall(COUNTS)).map(([name, n]) => [name, Number(n)]))
