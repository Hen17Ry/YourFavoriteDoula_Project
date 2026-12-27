import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { findBodySchema, saveDraft } from '../../utils/contents/drafts'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), revision: z.int().min(0), body: z.record(z.string().max(40), z.unknown()) })

/** Enregistre un brouillon, tout seul pendant l'écriture. 409 : quelqu'un a écrit entre-temps, et rien n'est écrasé. */
export default defineEventHandler(async (event) => {
  const actor = await requireRole(event, 'ADMIN', 'DOULA')
  const { id, revision, body } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'draftsByUser', actor.userId)
    const db = usePrisma(), fields = await findBodySchema(db, actor, id)
    if (!fields) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    const parsed = fields.safeParse(body)
    if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Bad Request', data: { code: 'invalid', field: String(parsed.error.issues[0]?.path[0] ?? '') } })
    const result = await saveDraft(db, actor, id, revision, parsed.data)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status === 'conflict') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'conflict', revision: result.revision, by: result.by, at: result.at, draft: result.draft } })
    return result
  })
})
