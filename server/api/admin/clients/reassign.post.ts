import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { reassignClient } from '../../../utils/departure'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), doulaId: z.uuid() })

/** Confie une cliente suivie seule à une autre doula. Elle et les deux doulas sont prévenues. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, doulaId } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await reassignClient(usePrisma(), userId, id, doulaId)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result === 'taken') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'taken' } })
    wakeWorker(event)
    return { ok: true }
  })
})
