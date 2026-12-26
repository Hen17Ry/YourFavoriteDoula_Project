import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { shareOldMessages } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'
import { logSecurity } from '../../../utils/security-log'

const schema = z.strictObject({ doulaId: z.uuid(), on: z.boolean() })

/** Laisse sa doula actuelle lire les échanges d'avant, ou les referme. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { doulaId, on } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (!await shareOldMessages(usePrisma(), userId, doulaId, on)) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'changed' } })
    logSecurity(on ? 'messages_shared' : 'messages_unshared', { userId })
    return { ok: true }
  })
})
