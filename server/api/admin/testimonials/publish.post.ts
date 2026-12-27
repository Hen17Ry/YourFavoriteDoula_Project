import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { forgetLibrary } from '../../../utils/contents/published'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { publishTestimonial } from '../../../utils/testimonials'

const schema = z.strictObject({ id: z.uuid(), online: z.boolean() })

/** Met un avis en ligne, ou le retire. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, online } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await publishTestimonial(usePrisma(), userId, id, online)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    forgetLibrary()
    return { ok: true }
  })
})
