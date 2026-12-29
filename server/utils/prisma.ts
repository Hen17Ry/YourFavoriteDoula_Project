import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../prisma/generated/client'
import { getEnv } from './env'

let client: PrismaClient | undefined

/** Client Prisma partagé par tout le serveur, créé au premier appel. */
export function usePrisma(): PrismaClient {
  client ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: getEnv().DATABASE_URL,
      connectionTimeoutMillis: 2000,
      // Base figée sans être arrêtée : la demande échoue au lieu d'attendre sans fin et de garder une connexion
      query_timeout: 15_000,
      statement_timeout: 15_000,
    }),
  })
  return client
}

export async function closePrisma(): Promise<void> {
  await client?.$disconnect()
  client = undefined
}
