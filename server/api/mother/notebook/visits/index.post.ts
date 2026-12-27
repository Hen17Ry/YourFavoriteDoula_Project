import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { newVisitSchema } from '../../../../utils/notebook-input'
import { createVisit } from '../../../../utils/visits'
import { usePrisma } from '../../../../utils/prisma'

/** Note un rendez-vous. Tout est facultatif, même la date. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, newVisitSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await createVisit(usePrisma(), userId, input)
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return { id: result.id }
  })
})
