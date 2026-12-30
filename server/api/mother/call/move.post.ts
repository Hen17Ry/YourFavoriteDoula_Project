import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { findOwnCall, moveCall } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ startsAt: z.iso.datetime({ precision: 3 }), doulaId: z.uuid() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { startsAt, doulaId } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const call = await findOwnCall(usePrisma(), userId)
    const status = call ? (await moveCall(usePrisma(), useRedis(), call, new Date(startsAt), new Date(), doulaId)).status : 'ended'
    if (status !== 'moved') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: status === 'taken' ? 'taken' : 'expired' } })
    wakeWorker(event)
    logSecurity('call_moved', { userId })
    return { ok: true }
  })
})
