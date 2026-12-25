import { enforceLimit, getIpMark, orUnavailable, requireUser, writeSession } from '../../../utils/auth'
import { consumeIdentityCode } from '../../../utils/identity'
import { factorSchema, readInput } from '../../../utils/input'
import { notify } from '../../../utils/notify'
import { usePrisma } from '../../../utils/prisma'
import { clearLimit } from '../../../utils/rate-limit'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'
import { consumeFactor, moveSetupSecret } from '../../../utils/two-factor'

/** Confirme l'identité et ouvre dix minutes pour les actions sensibles, avec un nouvel identifiant de session. */
export default defineEventHandler(async (event) => {
  const auth = await requireUser(event)
  const { userId, role, token, hasFactor, expiresAt } = auth
  const input = await readInput(event, factorSchema)
  const isRecovery = 'recoveryCode' in input
  return orUnavailable(async () => {
    const limit = hasFactor ? 'twoFactorByUser' : 'identityByUser'
    await enforceLimit(event, limit, userId)
    const valid = hasFactor
      ? await consumeFactor(usePrisma(), userId, input)
      : !isRecovery && await consumeIdentityCode(useRedis(), token, input.code)
    if (!valid) {
      logSecurity('identity_failed', { userId, ip: getIpMark(event) })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    await moveSetupSecret(useRedis(), token, await writeSession(event, { userId, role, stage: 'full', expiresAt }))
    await clearLimit(useRedis(), limit, userId)
    logSecurity('identity_confirmed', { userId, ip: getIpMark(event) })
    if (isRecovery) notify(event, auth, 'recoveryCodeUsed')
    return { ok: true }
  })
})
