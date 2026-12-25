import { z } from 'zod'
import { enforceLimit, getIpMark, orUnavailable, requireStage, writeSession } from '../../utils/auth'
import { codeSchema, readInput, returnSchema } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { clearLimit } from '../../utils/rate-limit'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { consumeRecoveryCode, consumeTotp } from '../../utils/two-factor'
import { getNextPath } from '../../../shared/utils/paths'

const schema = z.union([
  z.strictObject({ code: codeSchema, returnTo: returnSchema }),
  z.strictObject({ recoveryCode: z.string().min(12).max(20), returnTo: returnSchema }),
])

export default defineEventHandler(async (event) => {
  const { userId, role } = await requireStage(event, 'verify')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'twoFactorByUser', userId)
    const isTotp = 'code' in input
    const valid = isTotp ? await consumeTotp(usePrisma(), userId, input.code) : await consumeRecoveryCode(usePrisma(), userId, input.recoveryCode)
    const method = isTotp ? 'totp' : 'recovery_code'
    if (!valid) {
      logSecurity('two_factor_failed', { userId, ip: getIpMark(event), method })
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'wrong' } })
    }
    await writeSession(event, { userId, role, stage: 'full' })
    await clearLimit(useRedis(), 'twoFactorByUser', userId)
    logSecurity(isTotp ? 'two_factor_succeeded' : 'recovery_code_used', { userId, ip: getIpMark(event), method })
    return { next: getNextPath('full', role, input.returnTo) }
  })
})
