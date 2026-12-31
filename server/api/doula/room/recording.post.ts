import { z } from 'zod'
import { enforceLimit, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { reportRecording, roomNotFound, withRooms } from '../../../utils/rooms/enter'
import { askRecording, stopRecording } from '../../../utils/rooms/recordings'

const schema = z.strictObject({ id: z.uuid(), action: z.enum(['ask', 'stop']) })

/** Demander à enregistrer le son, ou arrêter. Demander ne commence rien : la mère répond dans la salle. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, action } = await readInput(event, schema)
  return withRooms(async (rooms) => {
    await enforceLimit(event, 'roomByUser', userId)
    if (action === 'ask') return reportRecording(await askRecording(usePrisma(), useRedis(), rooms, userId, id))
    if (!await stopRecording(usePrisma(), rooms, { userId, role: 'DOULA' }, id)) throw roomNotFound()
    return { ok: true }
  })
})
