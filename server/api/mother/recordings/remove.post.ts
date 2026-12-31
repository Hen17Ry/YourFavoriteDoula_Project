import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { hasRooms, useRooms } from '../../../utils/rooms'
import { removeRecording } from '../../../utils/rooms/recordings'

/** Effacer un enregistrement, pour elle et pour sa doula. Sans raison à donner. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await removeRecording(usePrisma(), hasRooms() ? useRooms() : null, userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
