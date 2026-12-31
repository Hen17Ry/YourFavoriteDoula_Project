import { requireOwned, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { hasRooms, useRooms } from '../../../utils/rooms'
import { readRecording } from '../../../utils/rooms/recordings'
import { readRoomPage } from '../../../utils/rooms/view'

/** La page d'appel d'une doula : ses appels, ses clientes et ses groupes actuels seulement. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, async (userId) => {
    const who = { userId, role: 'DOULA' as const }, page = await readRoomPage(usePrisma(), who, id)
    return page && { ...page, recording: await readRecording(usePrisma(), useRedis(), hasRooms() ? useRooms() : null, who, id) }
  })
})
