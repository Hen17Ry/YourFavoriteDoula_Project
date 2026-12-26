import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { wakeWorker } from '../../utils/call-queue'
import { askHelp } from '../../utils/help'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { logSecurity } from '../../utils/security-log'

/** Rien à écrire : ni la cliente, ni le sujet ne sont transmis. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  await readInput(event, z.strictObject({}))
  return orUnavailable(async () => {
    await enforceLimit(event, 'helpByUser', userId)
    await askHelp(usePrisma(), userId)
    wakeWorker(event)
    logSecurity('help_asked', { userId })
    return { ok: true }
  })
})
