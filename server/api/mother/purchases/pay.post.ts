import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { startInstallment } from '../../../utils/checkout'
import { getEnv } from '../../../utils/env'
import { readInput } from '../../../utils/input'
import { usePayments } from '../../../utils/payments'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ paymentId: z.uuid() })

/** Payer une échéance en retard, avec la carte de son choix. L'échéance d'une autre répond comme si elle n'existait pas. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { paymentId } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await startInstallment(usePrisma(), usePayments(), userId, paymentId, getEnv().APP_URL)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'open') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return { url: result.url }
  })
})
