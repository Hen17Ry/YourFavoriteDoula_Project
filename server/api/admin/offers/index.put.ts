import { createError } from 'h3'
import { z } from 'zod'
import { offerSchema } from '../../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { updateOffer } from '../../../utils/offers'
import { usePrisma } from '../../../utils/prisma'

const schema = offerSchema.extend({ id: z.uuid() })

/** Change une offre pour les prochains achats. Un achat passé garde ses propres copies. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, ...offer } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await updateOffer(usePrisma(), userId, id, offer)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
