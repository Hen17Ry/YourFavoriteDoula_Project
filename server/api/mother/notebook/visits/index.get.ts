import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readVisits } from '../../../../utils/visits'
import { usePrisma } from '../../../../utils/prisma'

/** Ses rendez-vous médicaux. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookReadsByUser', userId)
    return readVisits(usePrisma(), userId)
  })
})
