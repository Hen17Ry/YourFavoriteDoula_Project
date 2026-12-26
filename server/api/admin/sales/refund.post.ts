import { createError } from 'h3'
import { z } from 'zod'
import { REFUND_REASONS } from '../../../../shared/utils/sales'
import { enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { codeSchema, readInput } from '../../../utils/input'
import { usePayments } from '../../../utils/payments'
import { usePrisma } from '../../../utils/prisma'
import { clearLimit } from '../../../utils/rate-limit'
import { useRedis } from '../../../utils/redis'
import { requestRefund, sendRefund } from '../../../utils/refunds'
import { logSecurity } from '../../../utils/security-log'
import { consumeFactor } from '../../../utils/two-factor'

const cents = z.number().int().positive().max(100_000_000)
/** `expected` : ce qui restait à rendre à l'écran. Un second clic, ou un autre administrateur, est donc refusé. */
const schema = z.strictObject({ id: z.uuid(), amountCents: cents, expected: cents, reason: z.enum(REFUND_REASONS), code: codeSchema })

/** Rembourse tout ou partie. Demande une vérification récente et un nouveau code. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, code, ...request } = await readInput(event, schema)
  return orUnavailable(async () => {
    const db = usePrisma()
    await enforceLimit(event, 'twoFactorByUser', userId)
    if (!await consumeFactor(db, userId, { code })) {
      logSecurity('two_factor_failed', { userId, ip: getIpMark(event), reason: 'refund' })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    await clearLimit(useRedis(), 'twoFactorByUser', userId)
    const result = await requestRefund(db, userId, id, request)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    // Le prestataire ne répond pas ? La demande est écrite : le worker la renvoie, avec la même clé
    for (const refund of result.ids) await sendRefund(db, usePayments(), refund).catch(() => logSecurity('payment_check_failed', { reason: 'refund' }))
    wakeWorker(event)
    return { ok: true, isFull: result.isFull }
  })
})
