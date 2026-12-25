import { createError } from 'h3'
import { z } from 'zod'
import { enforceSubjectLimit, getIpMark, orUnavailable } from '../../utils/auth'
import { requireCallLink, tokenSchema } from '../../utils/call-link'
import { wakeWorker } from '../../utils/call-queue'
import { moveCall } from '../../utils/calls'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ token: tokenSchema, startsAt: z.iso.datetime({ precision: 3 }), doulaId: z.uuid() })

export default defineEventHandler(async (event) => {
  const { token, startsAt, doulaId } = await readInput(event, schema)
  return orUnavailable(async () => {
    const call = await requireCallLink(event, token)
    await enforceSubjectLimit(event, 'callMoves', call.id)
    const { status } = await moveCall(usePrisma(), useRedis(), call, new Date(startsAt), new Date(), doulaId)
    if (status !== 'moved') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: status === 'taken' ? 'taken' : 'expired' } })
    wakeWorker(event)
    logSecurity('call_moved', { ip: getIpMark(event) })
    return { ok: true }
  })
})
