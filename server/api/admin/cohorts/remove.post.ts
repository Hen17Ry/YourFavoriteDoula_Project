import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { deleteCohort } from '../../../utils/cohorts'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Efface un groupe créé par erreur. Impossible dès qu'une personne y est liée. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await deleteCohort(usePrisma(), userId, id)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result === 'enrolled') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'enrolled' } })
    return { ok: true }
  })
})
