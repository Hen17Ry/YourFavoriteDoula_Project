import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { resolveComment } from '../../utils/contents/drafts'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), done: z.boolean() })

/** Coche une remarque traitée, ou la rouvre. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id, done } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'draftsByUser', actor.userId)
    if (!await resolveComment(usePrisma(), actor, id, done)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
