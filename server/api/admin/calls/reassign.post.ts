import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { reassignCall } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ id: z.uuid(), doulaId: z.uuid() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id, doulaId } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await reassignCall(usePrisma(), userId, id, doulaId)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result === 'taken' ? 'taken' : 'expired' } })
    wakeWorker(event)
    logSecurity('call_reassigned', { userId })
    return { ok: true }
  })
})
