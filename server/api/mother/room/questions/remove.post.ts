import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { idSchema, readInput } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'
import { roomNotFound } from '../../../../utils/rooms/enter'
import { removeQuestion } from '../../../../utils/rooms/questions'

/** Efface une de ses questions. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await removeQuestion(usePrisma(), userId, id)) throw roomNotFound()
    return { ok: true }
  })
})
