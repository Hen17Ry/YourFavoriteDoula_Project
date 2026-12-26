import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { markRead } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

const schema = z.strictObject({ doulaId: z.uuid(), asOf: z.iso.datetime() })

/** Lus jusqu'à l'heure de la page affichée. Seulement ses propres conversations : le filtre est son compte. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { doulaId, asOf } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'threadByUser', userId)
    await markRead(usePrisma(), { motherId: userId, doulaId }, userId, new Date(asOf))
    return { ok: true }
  })
})
