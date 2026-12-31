import { createError } from 'h3'
import { z } from 'zod'
import { CALL_QUESTION_MAX } from '../../../../../shared/utils/rooms'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'
import { roomNotFound } from '../../../../utils/rooms/enter'
import { addQuestion } from '../../../../utils/rooms/questions'

const schema = z.strictObject({ id: z.uuid(), text: z.string().trim().min(1).max(CALL_QUESTION_MAX), isShared: z.boolean() })
const CODES = { consent: 'consent', full: 'full', over: 'closed' } as const

/** Une question pour un appel à elle. Gardée pour elle, sauf si elle choisit de la partager. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await addQuestion(usePrisma(), userId, input)
    if (result.status === 'unknown') throw roomNotFound()
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: CODES[result.status] } })
    return result.question
  })
})
