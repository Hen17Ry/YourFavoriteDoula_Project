import type { H3Event } from 'h3'
import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit } from './auth'
import { findCallByToken } from './calls'
import { usePrisma } from './prisma'

/** Jeton d'un lien personnel. Toujours dans le corps de la requête : une adresse finit dans les journaux. */
export const tokenSchema = z.string().regex(/^[\w-]{43}$/)

/** Exige un lien personnel valable. Inconnu, remplacé ou terminé : la même réponse. */
export async function requireCallLink(event: H3Event, token: string) {
  await enforceLimit(event, 'callLinkByIp')
  const call = await findCallByToken(usePrisma(), token)
  if (!call) throw createError({ statusCode: 410, statusMessage: 'Gone', data: { code: 'expired' } })
  return call
}
