import { orUnavailable, requireRole } from '../../utils/auth'
import { readOverview } from '../../utils/admin'
import { usePrisma } from '../../utils/prisma'

/** Accueil de l'administrateur : ce qui demande une action, puis quelques nombres. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'ADMIN')
  return orUnavailable(async () => ({ firstName, ...await readOverview(usePrisma(), userId) }))
})
