import { clearSessionCookie, getIpMark, orUnavailable, requireUser } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { dropClosedPush } from '../../utils/push'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { closeAllSessions } from '../../utils/sessions'

export default defineEventHandler(async (event) => {
  const { userId } = await requireUser(event)
  await orUnavailable(async () => {
    await closeAllSessions(useRedis(), userId)
    await dropClosedPush(usePrisma(), useRedis(), userId)
  })
  logSecurity('logout_all', { userId, ip: getIpMark(event) })
  clearSessionCookie(event)
  return { ok: true }
})
