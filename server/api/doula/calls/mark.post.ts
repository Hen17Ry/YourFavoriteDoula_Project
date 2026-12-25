import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { markCall } from '../../../utils/calls'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), status: z.enum(['COMPLETED', 'NO_SHOW']) })

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  const { id, status } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    // L'appel d'une autre doula répond comme un appel qui n'existe pas
    if (!await markCall(usePrisma(), userId, id, status)) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ok: true }
  })
})
