import type { H3Event } from 'h3'
import { createError } from 'h3'
import { enforceLimit } from './auth'
import { usePrisma } from './prisma'
import { findProposalByToken } from './proposals'

/** Exige le lien personnel d'une proposition. Inconnu ou effacé : la même réponse. */
export async function requireProposalLink(event: H3Event, token: string): Promise<string> {
  await enforceLimit(event, 'saleLinkByIp')
  const id = await findProposalByToken(usePrisma(), token)
  if (!id) throw createError({ statusCode: 410, statusMessage: 'Gone', data: { code: 'expired' } })
  return id
}
