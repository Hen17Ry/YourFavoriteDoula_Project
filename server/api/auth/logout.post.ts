import { clearSessionCookie, getAuth, getIpMark, orUnavailable } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { dropClosedPush } from '../../utils/push'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { closeSession } from '../../utils/sessions'

/** Marche aussi pendant la double authentification. */
export default defineEventHandler(async (event) => {
  const auth = await getAuth(event)
  if (auth) {
    await orUnavailable(async () => {
      await closeSession(useRedis(), auth.token)
      await dropClosedPush(usePrisma(), useRedis(), auth.userId)
    })
    logSecurity('logout', { userId: auth.userId, ip: getIpMark(event) })
  }
  clearSessionCookie(event)
  return { ok: true }
})
