import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { resetDoulaFactor } from '../../../utils/doulas'
import { codeSchema, readInput } from '../../../utils/input'
import { notify } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { clearLimit } from '../../../utils/rate-limit'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'
import { consumeFactor } from '../../../utils/two-factor'

const schema = z.strictObject({ id: z.uuid(), code: codeSchema })

/** Téléphone perdu d'une doula. Demande une vérification récente et un nouveau code. Jamais pour un administrateur. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, code } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'twoFactorByUser', userId)
    if (!await consumeFactor(usePrisma(), userId, { code })) {
      logSecurity('two_factor_failed', { userId, ip: getIpMark(event), reason: 'reset' })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    await clearLimit(useRedis(), 'twoFactorByUser', userId)
    const doula = await resetDoulaFactor(usePrisma(), useRedis(), userId, id)
    if (!doula) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    logSecurity('two_factor_reset', { userId: id, ip: getIpMark(event), reason: 'admin' })
    notify(event, { userId: id, ...doula }, 'twoFactorReset')
    return { ok: true }
  })
})
