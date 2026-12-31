import { z } from 'zod'
import { enforceLimit, getIpMark, getLoginBrowser, openConfirmed, orUnavailable } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { consumeLink } from '../../utils/login-requests'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ token: z.string().regex(/^[\w-]{43}$/) })

export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'checkByIp')
    const found = await consumeLink(useRedis(), token, getLoginBrowser(event))
    const next = found && await openConfirmed(event, found.userId, 'link', found.isSameBrowser, found.returnTo)
    if (next) return { next }

    logSecurity('login_failed', { ip: getIpMark(event), method: 'link', reason: 'expired' })
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: 'expired' } })
  })
})
