import { requireOwned, requireRole } from '../../../utils/auth'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { readRoomPage } from '../../../utils/rooms/view'

/** Sa page d'appel. Le moment d'une autre répond comme s'il n'existait pas. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'MOTHER')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, userId => readRoomPage(usePrisma(), { userId, role: 'MOTHER' }, id))
})
