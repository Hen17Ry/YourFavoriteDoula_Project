import { enforceLimit, orUnavailable } from '../../utils/auth'
import { getOpenSlots } from '../../utils/calls'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'

/** Heures libres de toutes les doulas, en temps universel, avec leur prénom. Rien sur les autres appels. */
export default defineEventHandler(event => orUnavailable(async () => {
  await enforceLimit(event, 'callSlotsByIp')
  return getOpenSlots(usePrisma(), useRedis())
}))
