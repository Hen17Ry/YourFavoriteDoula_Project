import { enforceLimit, getIpMark, orUnavailable, requireRecentLogin } from '../../utils/auth'
import { buildExport } from '../../utils/export'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'
import { listSessions } from '../../utils/sessions'

/** Créé à la demande et envoyé dans cette réponse : jamais gardé ici, jamais envoyé par e-mail. */
export default defineEventHandler(async (event) => {
  const { userId, token } = await requireRecentLogin(event, 'MOTHER')
  return orUnavailable(async () => {
    await enforceLimit(event, 'exportByUser', userId)
    const data = await buildExport(usePrisma(), userId, await listSessions(useRedis(), userId, token))
    logSecurity('data_exported', { userId, ip: getIpMark(event) })
    return data
  })
})
