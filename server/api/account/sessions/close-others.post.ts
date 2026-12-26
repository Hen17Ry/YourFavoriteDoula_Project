import { enforceLimit, getIpMark, orUnavailable, requireUser } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'
import { dropClosedPush } from '../../../utils/push'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'
import { closeOtherSessions } from '../../../utils/sessions'

export default defineEventHandler(async (event) => {
  const { userId, token } = await requireUser(event)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await closeOtherSessions(useRedis(), userId, token)
    await dropClosedPush(usePrisma(), useRedis(), userId)
    logSecurity('session_closed', { userId, ip: getIpMark(event), reason: 'others' })
    return { ok: true }
  })
})
