import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { cancelProposal } from '../../../utils/proposals'

const schema = z.strictObject({ id: z.uuid() })

/** Annule une proposition pas encore payée. Le lien de la mère ne permet plus de payer. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await cancelProposal(usePrisma(), userId, id)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    return { ok: true }
  })
})
