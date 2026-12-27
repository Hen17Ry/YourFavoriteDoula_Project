import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { noteSchema, quoteSchema } from '../../../utils/contents/clean'
import { addComment } from '../../../utils/contents/review'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), versionId: z.uuid(), field: z.string().regex(/^[a-zA-Z]{1,40}$/), quote: quoteSchema, text: noteSchema })

/** Une remarque sur un passage. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'REVIEWER')
  const { id, ...comment } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'draftsByUser', userId)
    if (!await addComment(usePrisma(), userId, id, comment)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    return { ok: true }
  })
})
