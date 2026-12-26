import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { moveSession } from '../../../utils/cohort-sessions'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ id: z.uuid(), day: z.iso.date().refine(day => day >= '2026-01-01' && day <= '2100-01-01'), minute: z.number().int().min(0).max(1425) })

/** Nouvelle date, à l'horloge de l'administrateur. Toutes les inscrites sont prévenues. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id, ...time } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'agendaByUser', userId)
    const result = await moveSession(usePrisma(), { userId, role: 'ADMIN' }, id, time)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    wakeWorker(event)
    logSecurity('session_moved', { userId })
    return { ok: true }
  })
})
