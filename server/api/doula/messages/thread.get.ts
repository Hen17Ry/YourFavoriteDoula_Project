import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readHelp } from '../../../utils/help'
import { readQuery } from '../../../utils/input'
import { readDoulaThread } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ id: z.uuid(), before: z.uuid().optional(), old: z.literal('1').optional() })

/** Une conversation. `old` : les échanges d'avant, seulement si la mère l'accepte. Sinon, la même réponse que pour une inconnue. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const { id, before, old } = readQuery(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'threadByUser', userId)
    const db = usePrisma()
    const thread = await readDoulaThread(db, userId, id, { before, old: old === '1' })
    if (!thread) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
    return { ...thread, help: await readHelp(db, userId) }
  })
})
