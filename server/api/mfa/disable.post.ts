import { enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../utils/auth'
import { factorSchema, readInput } from '../../utils/input'
import { notify } from '../../utils/notify'
import { usePrisma } from '../../utils/prisma'
import { clearLimit } from '../../utils/rate-limit'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { consumeFactor, disableTwoFactor } from '../../utils/two-factor'

/** Pour une mère seulement : elle est obligatoire pour la doula. Demande une vérification récente et un code. */
export default defineEventHandler(async (event) => {
  const auth = await requireRecentLogin(event, 'MOTHER')
  const { userId } = auth
  const input = await readInput(event, factorSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'twoFactorByUser', userId)
    if (!await consumeFactor(usePrisma(), userId, input)) {
      logSecurity('two_factor_failed', { userId, ip: getIpMark(event), reason: 'disable' })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    await disableTwoFactor(usePrisma(), userId)
    await clearLimit(useRedis(), 'twoFactorByUser', userId)
    logSecurity('two_factor_disabled', { userId, ip: getIpMark(event) })
    notify(event, auth, 'twoFactorDisabled')
    return { ok: true }
  })
})
