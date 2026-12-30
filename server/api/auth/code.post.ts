import { z } from 'zod'
import { enforceLimit, getIpMark, getLoginBrowser, openConfirmed, orUnavailable } from '../../utils/auth'
import { codeSchema, readInput, returnSchema } from '../../utils/input'
import type { CodeResult } from '../../utils/login-requests'
import { consumeCode } from '../../utils/login-requests'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ code: codeSchema, returnTo: returnSchema })

export default defineEventHandler(async (event) => {
  const { code, returnTo } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'checkByIp')
    const browser = getLoginBrowser(event)
    const result: CodeResult = browser ? await consumeCode(useRedis(), browser, code) : { status: 'expired' }
    const next = result.status === 'ok' && await openConfirmed(event, result.userId, 'code', true, returnTo)
    if (next) return { next }

    const reason = result.status === 'ok' ? 'expired' : result.status
    logSecurity(reason === 'blocked' ? 'login_blocked' : 'login_failed', { ip: getIpMark(event), method: 'code', reason })
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized', data: { code: reason } })
  })
})
