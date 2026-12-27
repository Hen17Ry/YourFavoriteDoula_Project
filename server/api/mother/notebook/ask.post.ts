import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { planKind } from '../../../utils/notebook-input'
import { askTeam } from '../../../utils/visits'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ type: planKind, promptIds: z.array(z.string().regex(/^[\w-]{1,24}$/)).min(1).max(80) })

/** Ses réponses « à demander à mon équipe » deviennent des questions du prochain rendez-vous, parce qu'elle le demande. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const input = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'notebookByUser', userId)
    const result = await askTeam(usePrisma(), userId, input)
    if (result.status === 'unknown') throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    if (result.status !== 'done') throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: result.status } })
    return { id: result.id, isNew: result.isNew, added: result.added }
  })
})
