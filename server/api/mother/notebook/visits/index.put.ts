import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { visitSchema } from '../../../../utils/notebook-input'
import { saveVisit } from '../../../../utils/visits'
import { usePrisma } from '../../../../utils/prisma'

/** Un rendez-vous, enregistré pendant qu'elle écrit. Changé ailleurs entre-temps : 409, avec l'autre version, et rien n'est écrit. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, visitSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await saveVisit(usePrisma(), userId, input)
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status, ...result.status === 'conflict' ? { current: result.current } : {} } })
    return { revision: result.revision, reminderOff: result.reminderOff }
  })
})
