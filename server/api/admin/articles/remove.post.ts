import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { removeArticle } from '../../../utils/contents/drafts'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Efface un article jamais mis en ligne. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await removeArticle(usePrisma(), id)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
