import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { resolveSale } from '../../../utils/sales'

const schema = z.strictObject({ id: z.uuid() })

/** Le cas signalé est réglé autrement que par un remboursement. L'historique garde qui l'a décidé. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await resolveSale(usePrisma(), userId, id)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    return { ok: true }
  })
})
