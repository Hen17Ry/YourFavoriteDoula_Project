import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { resumeJourney } from '../../../utils/pause'
import { usePrisma } from '../../../utils/prisma'

/** Reprendre : seulement elle. Aucune autre route ne lève une pause. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await resumeJourney(usePrisma(), userId)
    return { ok: true }
  })
})
