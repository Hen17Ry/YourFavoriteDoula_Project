import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { restoreVersion } from '../../utils/contents/drafts'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), version: z.uuid() })

/** Reprend une ancienne version comme brouillon. Le site ne change pas : il faut encore relire et publier. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id, version } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'draftsByUser', actor.userId)
    if (!await restoreVersion(usePrisma(), actor, id, version)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
