import { createError } from 'h3'
import { z } from 'zod'
import { cohortSchema, getSessionTimes, sessionsSchema } from '../../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readZone } from '../../../utils/admin'
import { wakeWorker } from '../../../utils/call-queue'
import { updateCohort } from '../../../utils/cohorts'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = cohortSchema.extend({ id: z.uuid(), sessions: sessionsSchema.nullable() })

/** Modifie un groupe. `sessions` vide : les heures ne changent pas. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id, sessions, ...cohort } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const db = usePrisma()
    const times = sessions && getSessionTimes(sessions, await readZone(db, userId))
    if (sessions && !times) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'order' } })
    const result = await updateCohort(db, userId, id, cohort, times)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status, session: 'session' in result ? result.session : undefined } })
    wakeWorker(event)
    return { ok: true }
  })
})
