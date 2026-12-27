import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../utils/auth'
import { wakeWorker } from '../../utils/call-queue'
import { noteSchema } from '../../utils/contents/clean'
import { forgetLibrary } from '../../utils/contents/published'
import { decideReview } from '../../utils/contents/review'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

const schema = z.strictObject({ id: z.uuid(), versionId: z.uuid(), decision: z.enum(['APPROVED', 'CHANGES']), note: z.union([z.literal(''), noteSchema]) })

/** Approuve la version exacte qu'il a lue, ou demande une correction. Un autre texte envoyé entre-temps : 409. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'REVIEWER')
  const { id, ...choice } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    const result = await decideReview(usePrisma(), userId, id, choice)
    if (result === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result } })
    forgetLibrary()
    wakeWorker(event)
    logSecurity('content_reviewed', { userId })
    return { ok: true }
  })
})
