import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { forgetLibrary } from '../../../utils/contents/published'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { removeTestimonial } from '../../../utils/testimonials'

/** Efface un avis : la personne a repris son accord. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await removeTestimonial(usePrisma(), userId, id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    forgetLibrary()
    return { ok: true }
  })
})
