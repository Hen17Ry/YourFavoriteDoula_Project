import { createError } from 'h3'
import { z } from 'zod'
import { cancelSuspended } from '../../../utils/appointments'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), count: z.number().int().min(1) })

/** Accès suspendu : annule les rendez-vous à venir. `count` : leur nombre à l'écran. S'il a changé, rien n'est annulé. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, count } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await cancelSuspended(usePrisma(), userId, id, count)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result === 'changed') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    wakeWorker(event)
    return { ok: true }
  })
})
