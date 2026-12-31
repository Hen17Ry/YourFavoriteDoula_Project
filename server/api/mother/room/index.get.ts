import { requireOwned, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { hasRooms, useRooms } from '../../../utils/rooms'
import { readRecording } from '../../../utils/rooms/recordings'
import { readRoomPage } from '../../../utils/rooms/view'

/** Sa page d'appel. Le moment d'une autre répond comme s'il n'existait pas. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'MOTHER')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, async (userId) => {
    const who = { userId, role: 'MOTHER' as const }, page = await readRoomPage(usePrisma(), who, id)
    return page && { ...page, recording: await readRecording(usePrisma(), useRedis(), hasRooms() ? useRooms() : null, who, id) }
  })
})
