import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { cancelSession } from '../../../utils/cohort-sessions'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const result = await cancelSession(usePrisma(), { userId, role: 'ADMIN' }, id)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    wakeWorker(event)
    logSecurity('session_cancelled', { userId })
    return { ok: true }
  })
})
