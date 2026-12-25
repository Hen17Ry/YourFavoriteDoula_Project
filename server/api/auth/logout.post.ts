import { clearSessionCookie, getAuth, getIpMark, orUnavailable } from '../../utils/auth'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { closeSession } from '../../utils/sessions'

/** Marche aussi pendant la double authentification. */
export default defineEventHandler(async (event) => {
  const auth = await getAuth(event)
  if (auth) {
    await orUnavailable(() => closeSession(useRedis(), auth.token))
    logSecurity('logout', { userId: auth.userId, ip: getIpMark(event) })
  }
  clearSessionCookie(event)
  return { ok: true }
})
