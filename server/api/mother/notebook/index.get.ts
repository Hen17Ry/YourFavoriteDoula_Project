import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readNotebook } from '../../../utils/notebook'
import { usePrisma } from '../../../utils/prisma'

/** « Mon carnet » : ce qui existe, sans en montrer le contenu. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookReadsByUser', userId)
    return readNotebook(usePrisma(), userId)
  })
})
