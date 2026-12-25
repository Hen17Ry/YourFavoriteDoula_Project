import { Redis } from 'ioredis'
import { getEnv } from './env'

let client: Redis | undefined

/** Client Redis partagé par tout le serveur, créé au premier appel. */
export function useRedis(): Redis {
  if (!client) {
    client = new Redis(getEnv().REDIS_URL, {
      connectTimeout: 2000,
      // Échoue vite si Redis est arrêté, au lieu de laisser la requête en attente.
      maxRetriesPerRequest: 1,
      // Redis bloqué sans être arrêté : la requête échoue au lieu d'attendre sans fin.
      commandTimeout: 2000,
      retryStrategy: attempt => Math.min(attempt * 200, 2000),
    })

    // Un seul message par coupure, sans adresse ni identifiant.
    let reported = false
    client.on('error', () => {
      if (!reported) console.error('[redis] connexion perdue, nouvelles tentatives en cours')
      reported = true
    })
    client.on('ready', () => {
      reported = false
    })
  }
  return client
}

export function closeRedis(): void {
  client?.disconnect()
  client = undefined
}
