import { z } from 'zod'
import { weeklyHoursSchema } from '../../../../shared/utils/calls'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { saveHours } from '../../../utils/calendar'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ hours: weeklyHoursSchema })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  const { hours } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveHours(usePrisma(), userId, hours)
    return { ok: true }
  })
})
