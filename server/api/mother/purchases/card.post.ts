import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { startCardChange } from '../../../utils/cards'
import { getEnv } from '../../../utils/env'
import { readInput } from '../../../utils/input'
import { usePayments } from '../../../utils/payments'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ orderId: z.uuid() })

/** Changer la carte des échéances à venir, sur la page du prestataire. L'achat d'une autre répond comme s'il n'existait pas. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { orderId } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await startCardChange(usePrisma(), usePayments(), userId, orderId, getEnv().APP_URL)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'open') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'card' } })
    return { url: result.url }
  })
})
