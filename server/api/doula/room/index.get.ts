import { requireOwned, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { readRoomPage } from '../../../utils/rooms/view'

/** La page d'appel d'une doula : ses appels, ses clientes et ses groupes actuels seulement. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, userId => readRoomPage(usePrisma(), { userId, role: 'DOULA' }, id))
})
