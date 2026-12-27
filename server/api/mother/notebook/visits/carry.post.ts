import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { carryQuestions } from '../../../../utils/visits'
import { usePrisma } from '../../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), questions: z.array(z.uuid()).min(1).max(30) })

/** Reporte au rendez-vous suivant les questions qu'elle n'a pas posées. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await carryQuestions(usePrisma(), userId, input)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return { id: result.id, isNew: result.isNew, added: result.added }
  })
})
