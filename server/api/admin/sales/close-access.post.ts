import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { closeAfterDispute } from '../../../utils/disputes'
import { codeSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { clearLimit } from '../../../utils/rate-limit'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'
import { consumeFactor } from '../../../utils/two-factor'

const schema = z.strictObject({ id: z.uuid(), code: codeSchema })

/** Ferme l'accès après une contestation perdue. Demande une vérification récente et un nouveau code, comme un remboursement. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, code } = await readInput(event, schema)
  return orUnavailable(async () => {
    const db = usePrisma()
    await enforceLimit(event, 'twoFactorByUser', userId)
    if (!await consumeFactor(db, userId, { code })) {
      logSecurity('two_factor_failed', { userId, ip: getIpMark(event), reason: 'close_access' })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    await clearLimit(useRedis(), 'twoFactorByUser', userId)
    if (!await closeAfterDispute(db, userId, id)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    wakeWorker(event)
    return { ok: true }
  })
})
