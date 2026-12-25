import { createError } from 'h3'
import { cohortSchema, getSessionTimes, sessionsSchema } from '../../../../shared/utils/admin'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readZone } from '../../../utils/admin'
import { createCohort } from '../../../utils/cohorts'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = cohortSchema.extend({ sessions: sessionsSchema })

/** Crée un groupe et ses six séances. Les heures sont lues dans le fuseau de l'administrateur. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { sessions, ...cohort } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const db = usePrisma()
    const times = getSessionTimes(sessions, await readZone(db, userId))
    if (!times) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'order' } })
    const result = await createCohort(db, userId, cohort, times)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status, session: 'session' in result ? result.session : undefined } })
    return { id: result.id }
  })
})
