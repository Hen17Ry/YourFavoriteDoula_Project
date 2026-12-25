import { createError } from 'h3'
import { z } from 'zod'
import { CALL_NOTE_MAX } from '../../../../shared/utils/calls'
import { enforceLimit, orUnavailable, requireOwned, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { cancelCall } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ id: z.uuid(), note: z.string().trim().max(CALL_NOTE_MAX).regex(/^[^\p{C}<>]*$/u) })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  const { id, note } = await readInput(event, schema)
  const db = usePrisma()
  const call = await requireOwned(event, doulaId => db.discoveryCall.findFirst({ where: { id, doulaId }, select: { id: true, doulaId: true } }))
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await cancelCall(db, call, 'DOULA', note)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    wakeWorker(event)
    logSecurity('call_cancelled', { userId, reason: 'doula' })
    return { ok: true }
  })
})
