import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { findClient, markRead } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), asOf: z.iso.datetime() })

/** Lus jusqu'à l'heure de la page affichée. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, asOf } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'threadByUser', userId)
    const client = await findClient(usePrisma(), userId, id, new Date())
    if (!client) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    await markRead(usePrisma(), { motherId: client.motherId, doulaId: userId }, userId, new Date(asOf))
    return { ok: true }
  })
})
