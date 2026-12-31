import { requireRole } from '../../../utils/auth'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { roomNotFound, withRooms } from '../../../utils/rooms/enter'
import { endRoom } from '../../../utils/rooms/rooms'
import { logSecurity } from '../../../utils/security-log'

/** « Terminer pour toutes ». L'appel n'est ni noté, ni conclu : la doula le fait ensuite elle-même. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id } = await readInput(event, idSchema)
  return withRooms(async (rooms) => {
    if (!await endRoom(usePrisma(), rooms, userId, id)) throw roomNotFound()
    logSecurity('room_ended', { userId })
    return { ok: true }
  })
})
