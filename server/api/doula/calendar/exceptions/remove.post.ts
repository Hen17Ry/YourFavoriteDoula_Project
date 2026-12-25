import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { removeException } from '../../../../utils/calendar'
import { readInput } from '../../../../utils/input'
import { usePrisma } from '../../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid() })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  const { id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await removeException(usePrisma(), userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
