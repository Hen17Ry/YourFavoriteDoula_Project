import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { bookHeld } from '../../../utils/call-confirmed'
import { dropHold } from '../../../utils/holds'
import { readInput } from '../../../utils/input'
import { useRedis } from '../../../utils/redis'
import { takeWaiting } from '../../../utils/waiting-call'

/** `hold` : la demande montrée à l'écran. Une autre arrivée entre-temps n'est jamais confirmée à sa place. */
const schema = z.strictObject({ hold: z.uuid(), accept: z.boolean() })

/** La demande vient d'un autre navigateur : la mère a vu l'heure, la doula et le numéro, et répond elle-même. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { hold, accept } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const waiting = await takeWaiting(useRedis(), userId, hold)
    if (!waiting) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    if (accept) return { state: await bookHeld(event, waiting, userId) }
    await dropHold(useRedis(), hold)
    return { state: null }
  })
})
