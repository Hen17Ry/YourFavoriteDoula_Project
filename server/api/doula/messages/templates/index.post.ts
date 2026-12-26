import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { templateSchema } from '../../../../utils/message-input'
import { usePrisma } from '../../../../utils/prisma'
import { addTemplate } from '../../../../utils/reply-templates'

const schema = z.strictObject(templateSchema)

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const data = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await addTemplate(usePrisma(), userId, data)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'full' } })
    return { ok: true }
  })
})
