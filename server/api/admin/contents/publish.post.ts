import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { forgetLibrary } from '../../../utils/contents/published'
import { publishContent } from '../../../utils/contents/review'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ id: z.uuid(), versionId: z.uuid() })

/** Met en ligne la version approuvée, celle qu'il a sous les yeux, et elle seule. La base refuse aussi un texte de santé ou juridique sans approbation. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, versionId } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await publishContent(usePrisma(), userId, id, versionId)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    forgetLibrary()
    logSecurity('content_published', { userId })
    return { ok: true }
  })
})
