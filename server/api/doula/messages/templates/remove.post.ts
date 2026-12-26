import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { idSchema, readInput } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'
import { removeTemplate } from '../../../../utils/reply-templates'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await removeTemplate(usePrisma(), userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
