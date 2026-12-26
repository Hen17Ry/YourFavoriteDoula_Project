import { readDoulaAgenda } from '../../../utils/agenda'
import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'

/** Rendez-vous et séances de cette doula, et d'elle seule. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  return orUnavailable(() => readDoulaAgenda(usePrisma(), userId))
})
