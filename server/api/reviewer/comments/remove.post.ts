import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { removeComment } from '../../../utils/contents/review'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'REVIEWER')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'draftsByUser', userId)
    if (!await removeComment(usePrisma(), userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
