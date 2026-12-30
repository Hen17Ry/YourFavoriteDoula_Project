import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { hideGuide } from '../../utils/space'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER', 'DOULA', 'ADMIN')
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await hideGuide(usePrisma(), userId)
    return { ok: true }
  })
})
