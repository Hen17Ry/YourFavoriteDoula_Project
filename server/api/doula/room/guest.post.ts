import { z } from 'zod'
import { enforceLimit, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { roomNotFound, withRooms } from '../../../utils/rooms/enter'
import { excludeGuest, muteGuest } from '../../../utils/rooms/rooms'
import { logSecurity } from '../../../utils/security-log'

/** Il n'existe pas d'action pour allumer un micro ou une caméra : ni ici, ni chez le service vidéo. */
const schema = z.strictObject({ id: z.uuid(), identity: z.string().regex(/^[\w-]{16}$/), action: z.enum(['mute', 'remove', 'readmit']) })

/** Couper le micro d'une mère de sa salle, la faire sortir, ou la laisser revenir. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, identity, action } = await readInput(event, schema)
  return withRooms(async (rooms) => {
    await enforceLimit(event, 'roomByUser', userId)
    const db = usePrisma()
    const isDone = action === 'mute' ? await muteGuest(db, rooms, userId, id, identity) : await excludeGuest(db, rooms, userId, id, identity, action === 'remove')
    if (!isDone) throw roomNotFound()
    if (action === 'remove') logSecurity('room_guest_removed', { userId })
    return { ok: true }
  })
})
