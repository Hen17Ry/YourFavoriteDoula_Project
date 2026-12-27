import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { saveAnswer } from '../../../utils/notebook'
import { answerSchema } from '../../../utils/notebook-input'
import { usePrisma } from '../../../utils/prisma'

/** Une réponse, enregistrée pendant qu'elle écrit. Changée ailleurs entre-temps : 409, avec l'autre version, et rien n'est écrit. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, answerSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await saveAnswer(usePrisma(), userId, input)
    if (result.status === 'done') return { answer: result.answer, id: result.id }
    if (result.status === 'invalid') throw createError({ statusCode: 400, statusMessage: 'Bad Request', data: { code: 'invalid' } })
    throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status, ...result.status === 'conflict' ? { current: result.current } : {} } })
  })
})
