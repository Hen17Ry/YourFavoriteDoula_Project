import { createError } from 'h3'
import { orUnavailable, requireRole } from '../../utils/auth'
import { getTitle, getContentName } from '../../utils/contents/names'
import { readReview } from '../../utils/contents/review'
import { idSchema, readQuery } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

/** Un texte à relire. Hors de son domaine, ou pas encore envoyé : comme s'il n'existait pas. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'REVIEWER')
  const { id } = readQuery(event, idSchema)
  return orUnavailable(async () => {
    const review = await readReview(usePrisma(), userId, id)
    if (!review) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ...review, name: getContentName(review, getTitle(review.version.body)) }
  })
})
