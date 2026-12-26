import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { wakeWorker } from '../../../utils/call-queue'
import { readInput } from '../../../utils/input'
import { pauseJourney } from '../../../utils/pause'
import { usePrisma } from '../../../utils/prisma'

/** Un champ en trop est refusé : aucune raison ne peut arriver jusqu'ici, même par erreur. */
const schema = z.strictObject({ contact: z.boolean() })

/** Tout s'arrête, tout de suite. Une seconde demande change seulement le choix d'être contactée. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  const { contact } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await pauseJourney(usePrisma(), userId, contact)
    wakeWorker(event)
    return { ok: true }
  })
})
