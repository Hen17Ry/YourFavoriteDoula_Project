import { z } from 'zod'
import { RECORDING_VERSION } from '../../../../shared/utils/rooms'
import { enforceLimit, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { reportRecording, roomNotFound, withRooms } from '../../../utils/rooms/enter'
import { answerRecording, stopRecording } from '../../../utils/rooms/recordings'

/** Pour accepter, le texte lu à l'écran doit être celui d'aujourd'hui. */
const schema = z.union([
  z.strictObject({ id: z.uuid(), action: z.literal('accept'), version: z.literal(RECORDING_VERSION) }),
  z.strictObject({ id: z.uuid(), action: z.enum(['refuse', 'stop']) }),
])

/** Accepter, refuser ou arrêter l'enregistrement du son. Refuser ne laisse aucune trace durable et ne change rien d'autre. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id, action } = await readInput(event, schema)
  return withRooms(async (rooms) => {
    await enforceLimit(event, 'roomByUser', userId)
    if (action !== 'stop') return reportRecording(await answerRecording(usePrisma(), useRedis(), rooms, userId, id, action === 'accept'))
    if (!await stopRecording(usePrisma(), rooms, { userId, role: 'MOTHER' }, id)) throw roomNotFound()
    return { ok: true }
  })
})
