import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../../utils/auth'
import { readInput } from '../../../../utils/input'
import { templateSchema } from '../../../../utils/message-input'
import { usePrisma } from '../../../../utils/prisma'
import { saveTemplate } from '../../../../utils/reply-templates'

const schema = z.strictObject({ id: z.uuid(), ...templateSchema })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, ...data } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await saveTemplate(usePrisma(), userId, id, data)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
