import { createError } from 'h3'
import { exceptionSchema } from '../../../../../shared/utils/calls'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { addException } from '../../../../utils/calendar'
import { readInput } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  const exception = await readInput(event, exceptionSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await addException(usePrisma(), userId, exception)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'full' } })
    return { ok: true }
  })
})
