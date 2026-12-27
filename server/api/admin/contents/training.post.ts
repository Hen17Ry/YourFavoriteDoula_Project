import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRecentLogin } from '../../../utils/auth'
import { forgetLibrary } from '../../../utils/contents/published'
import { markTraining } from '../../../utils/contents/review'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), version: z.uuid(), seen: z.boolean() })

/** « Justificatif vu ». Une formation modifiée demande de revoir le justificatif. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRecentLogin(event, 'ADMIN')
  const { id, version, seen } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await markTraining(usePrisma(), userId, id, version, seen)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    forgetLibrary()
    return { ok: true }
  })
})
