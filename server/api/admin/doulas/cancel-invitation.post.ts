import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { cancelInvitation } from '../../../utils/doulas'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await cancelInvitation(usePrisma(), userId, id)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    logSecurity('invitation_cancelled', { userId })
    return { ok: true }
  })
})
