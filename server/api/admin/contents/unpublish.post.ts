import { createError } from 'h3'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { forgetLibrary } from '../../../utils/contents/published'
import { unpublishContent } from '../../../utils/contents/review'
import { idSchema, readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

/** Retire un contenu du site. Les numéros d'urgence ne se retirent pas. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id } = await readInput(event, idSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await unpublishContent(usePrisma(), userId, id)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    forgetLibrary()
    logSecurity('content_unpublished', { userId })
    return { ok: true }
  })
})
