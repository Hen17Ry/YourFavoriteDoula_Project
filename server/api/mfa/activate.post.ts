import { z } from 'zod'
import { enforceLimit, getIpMark, orUnavailable, requireSetup, writeSession } from '../../utils/auth'
import { codeSchema, readInput, returnSchema } from '../../utils/input'
import { notify } from '../../utils/notify'
import { usePrisma } from '../../utils/prisma'
import { clearLimit } from '../../utils/rate-limit'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { closeOtherSessions } from '../../utils/sessions'
import { checkTotp, enableTwoFactor, forgetSetupSecret, getSetupSecret } from '../../utils/two-factor'
import { getNextPath } from '../../../shared/utils/paths'

const schema = z.strictObject({ code: codeSchema, returnTo: returnSchema })

export default defineEventHandler(async (event) => {
  const auth = await requireSetup(event)
  const { userId, role, token } = auth
  // Une mère déjà connectée garde la fin prévue de sa session. L'étape de la doula, elle, en ouvre une vraie.
  const expiresAt = auth.stage === 'full' ? auth.expiresAt : undefined
  const { code, returnTo } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'twoFactorByUser', userId)
    const secret = await getSetupSecret(useRedis(), token, userId)
    const step = checkTotp(secret, code)
    if (step === null) {
      logSecurity('two_factor_failed', { userId, ip: getIpMark(event), method: 'totp', reason: 'setup' })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    const recoveryCodes = await enableTwoFactor(usePrisma(), userId, secret, step).catch((error: { code?: string }) => {
      // Déjà activée depuis une autre session : celle-ci doit repasser par la connexion.
      if (error.code !== 'P2002') throw error
      return null
    })
    if (!recoveryCodes) throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'login' } })
    await forgetSetupSecret(useRedis(), token)
    // Les autres appareils sont entrés sans ce second facteur.
    await closeOtherSessions(useRedis(), userId, await writeSession(event, { userId, role, stage: 'full', expiresAt }))
    await clearLimit(useRedis(), 'twoFactorByUser', userId)
    logSecurity('two_factor_enabled', { userId, ip: getIpMark(event) })
    notify(event, auth, 'twoFactorEnabled')
    return { recoveryCodes, next: getNextPath('full', role, returnTo) }
  })
})
