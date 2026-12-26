import { enforceLimit, orUnavailable, requireUser } from '../../../utils/auth'
import { startIdentityCheck } from '../../../utils/identity'
import { buildIdentityMail } from '../../../utils/mail-templates'
import { sendLater } from '../../../utils/notify'
import { useRedis } from '../../../utils/redis'

/** Avant une action sensible. Avec une application active, aucun e-mail : elle seule compte. */
export default defineEventHandler(async (event) => {
  const { userId, email, firstName, token, hasFactor } = await requireUser(event)
  if (hasFactor) return { method: 'app' as const }
  return orUnavailable(async () => {
    await enforceLimit(event, 'identityMailByUser', userId)
    const code = await startIdentityCheck(useRedis(), token)
    sendLater(event, 'identity', userId, buildIdentityMail({ to: email, firstName, code }))
    return { method: 'email' as const }
  })
})
