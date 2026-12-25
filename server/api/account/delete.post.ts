import { z } from 'zod'
import { DELETE_WORD } from '../../../shared/utils/consents'
import { deleteAccount } from '../../utils/accounts'
import { clearSessionCookie, enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ confirmation: z.string().max(40).trim().toLowerCase().pipe(z.literal(DELETE_WORD)) })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'MOTHER')
  await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'deleteByUser', userId)
    await deleteAccount(usePrisma(), useRedis(), userId)
    logSecurity('account_deleted', { userId, ip: getIpMark(event) })
    clearSessionCookie(event)
    return { ok: true }
  })
})
