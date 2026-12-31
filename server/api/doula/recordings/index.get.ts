import { orUnavailable, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { listRecordings } from '../../../utils/rooms/recordings'

/** Les enregistrements faits avec une mère, tant qu'elle l'accompagne. `id` : son accompagnement. Celui d'une autre : une liste vide. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(() => listRecordings(usePrisma(), { userId, role: 'DOULA' }, id))
})
