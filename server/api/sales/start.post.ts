import { createError } from 'h3'
import { z } from 'zod'
import { CHARTER_VERSION, TERMS_VERSION } from '../../../shared/utils/sales'
import { enforceSubjectLimit, orUnavailable } from '../../utils/auth'
import { tokenSchema } from '../../utils/call-link'
import { startProposal } from '../../utils/checkout'
import { getEnv } from '../../utils/env'
import { readInput } from '../../utils/input'
import { usePayments } from '../../utils/payments'
import { usePrisma } from '../../utils/prisma'
import { requireProposalLink } from '../../utils/proposal-link'

/** Les versions lues par la personne : un texte changé entre-temps doit être relu. Aucun prix n'est accepté ici. */
const schema = z.strictObject({ token: tokenSchema, terms: z.literal(TERMS_VERSION), charter: z.literal(CHARTER_VERSION) })

export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    const id = await requireProposalLink(event, token)
    await enforceSubjectLimit(event, 'saleStarts', id)
    const result = await startProposal(usePrisma(), usePayments(), id, getEnv().APP_URL)
    if (result.status !== 'open') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return { url: result.url }
  })
})
