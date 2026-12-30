import { createError } from 'h3'
import { z } from 'zod'
import { enforceSubjectLimit, orUnavailable } from '../../utils/auth'
import { tokenSchema } from '../../utils/link-token'
import { startProposal } from '../../utils/checkout'
import { readTermsVersions } from '../../utils/contents/published'
import { getEnv } from '../../utils/env'
import { readInput } from '../../utils/input'
import { usePayments } from '../../utils/payments'
import { usePrisma } from '../../utils/prisma'
import { requireProposalLink } from '../../utils/proposal-link'

/** Les versions lues par la personne : un texte changé entre-temps doit être relu. `card` : accord pour garder la carte. Aucun prix n'est accepté ici. */
const schema = z.strictObject({ token: tokenSchema, terms: z.string().regex(/^vente-\d{1,6}$/), charter: z.string().regex(/^charte-\d{1,6}$/), card: z.boolean() })

export default defineEventHandler(async (event) => {
  const { token, ...read } = await readInput(event, schema)
  return orUnavailable(async () => {
    const id = await requireProposalLink(event, token)
    await enforceSubjectLimit(event, 'saleStarts', id)
    const versions = await readTermsVersions(usePrisma())
    if (!versions || versions.terms !== read.terms || versions.charter !== read.charter) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: versions ? 'terms-changed' : 'unavailable' } })
    const result = await startProposal(usePrisma(), usePayments(), id, { ...versions, card: read.card }, getEnv().APP_URL)
    if (result.status !== 'open') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return { url: result.url }
  })
})
