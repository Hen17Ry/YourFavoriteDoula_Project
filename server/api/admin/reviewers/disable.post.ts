import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { disableReviewer } from '../../../utils/reviewers'
import { logSecurity } from '../../../utils/security-log'

/** Coupe l'accès d'un relecteur, invité ou actif. Ses sessions se ferment aussitôt. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await disableReviewer(usePrisma(), useRedis(), userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    logSecurity('reviewer_disabled', { userId })
    return { ok: true }
  })
})
