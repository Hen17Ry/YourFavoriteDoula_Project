import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'
import { listRecordings } from '../../../utils/rooms/recordings'

/** Les enregistrements de ses propres rendez-vous, tant qu'ils ne sont pas effacés. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(() => listRecordings(usePrisma(), { userId, role: 'MOTHER' }))
})
