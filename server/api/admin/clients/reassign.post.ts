import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { reassignClient } from '../../../utils/departure'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'

/** Pour chaque rendez-vous à venir : garder l'heure, annuler, ou une autre heure. */
const choice = z.strictObject({ id: z.uuid(), to: z.union([z.enum(['keep', 'cancel']), z.iso.datetime().transform(at => new Date(at))]) })
const schema = z.strictObject({ id: z.uuid(), doulaId: z.uuid(), appointments: z.array(choice).max(50) })

/** Confie une cliente suivie seule à une autre doula. Elle et les deux doulas sont prévenues. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, doulaId, appointments } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await reassignClient(usePrisma(), useRedis(), userId, id, doulaId, appointments)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    wakeWorker(event)
    return { ok: true }
  })
})
