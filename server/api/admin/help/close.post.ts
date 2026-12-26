import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { closeHelp } from '../../../utils/help'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** L'administrateur a joint la doula. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await closeHelp(usePrisma(), userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
