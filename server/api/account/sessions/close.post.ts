import { z } from 'zod'
import { enforceLimit, getIpMark, orUnavailable, requireUser } from '../../../utils/auth'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'
import { dropClosedPush } from '../../../utils/push'
import { useRedis } from '../../../utils/redis'
import { logSecurity } from '../../../utils/security-log'
import { closeSessionById } from '../../../utils/sessions'

const schema = z.strictObject({ id: z.string().regex(/^[0-9a-f]{16}$/) })

/** Ferme un autre appareil de la même personne. Déjà fermé ou inconnu : même réponse. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireUser(event)
  const { id } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    if (await closeSessionById(useRedis(), userId, id)) logSecurity('session_closed', { userId, ip: getIpMark(event) })
    await dropClosedPush(usePrisma(), useRedis(), userId)
    return { ok: true }
  })
})
