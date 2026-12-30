import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { markUnsuitable } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), on: z.boolean() })

/** Après un appel fait : ce n'est pas adapté. Aucune raison demandée, aucun e-mail : la doula le dit de vive voix. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, on } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await markUnsuitable(usePrisma(), userId, id, on)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
