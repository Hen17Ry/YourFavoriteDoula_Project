import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { saveWeeklyChoice } from '../../../utils/weekly'

const schema = z.strictObject({ choice: z.enum(['EMAIL', 'WEB_PUSH', 'NONE']), weekday: z.number().int().min(1).max(7), moment: z.enum(['MORNING', 'NOON', 'EVENING']) })

/** Comment, quel jour et à quel moment recevoir le message de la semaine. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const choice = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveWeeklyChoice(usePrisma(), userId, choice)
    return { ok: true }
  })
})
