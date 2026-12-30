import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { cancelCall, findOwnCall } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  await readInput(event, z.strictObject({}))
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const call = await findOwnCall(usePrisma(), userId)
    if (!call || !await cancelCall(usePrisma(), call, 'GUEST')) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    wakeWorker(event)
    logSecurity('call_cancelled', { userId, reason: 'guest' })
    return { ok: true }
  })
})
