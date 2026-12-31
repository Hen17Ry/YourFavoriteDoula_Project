import { createError } from 'h3'
import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { isPushAddress, savePush, usePushSigner } from '../../utils/push'
import { getSessionId } from '../../utils/sessions'

/** Seulement un service de notification connu : cette adresse sera appelée par le serveur. */
const schema = z.strictObject({ endpoint: z.string().max(1000).refine(isPushAddress) })

/** Les notifications sur cet appareil : pour une mère et pour une doula. Les autres rôles n'en reçoivent aucune. */
export default defineEventHandler(async (event) => {
  const { userId, token, isPaused } = await requireRole(event, 'MOTHER', 'DOULA')
  const { endpoint } = await readInput(event, schema)
  if (!usePushSigner() || isPaused) throw createError({ statusCode: 409, statusMessage: 'Conflict', data: { code: 'unavailable' } })
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await savePush(usePrisma(), userId, getSessionId(token), endpoint)
    return { ok: true }
  })
})
