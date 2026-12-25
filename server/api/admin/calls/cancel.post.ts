import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { cancelCall } from '../../../utils/calls'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const db = usePrisma()
    const call = await db.discoveryCall.findUnique({ where: { id }, select: { id: true, doulaId: true } })
    if (!call) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (!await cancelCall(db, call, { adminId: userId })) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'expired' } })
    wakeWorker(event)
    logSecurity('call_cancelled', { userId, reason: 'admin' })
    return { ok: true }
  })
})
