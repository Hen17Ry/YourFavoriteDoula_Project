import { enforceLimit, orUnavailable } from '../../utils/auth'
import { getCallDoulaId, getPublicSlots } from '../../utils/calls'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'

/** Heures libres, en temps universel. Rien sur la doula, rien sur les autres appels. */
export default defineEventHandler(event => orUnavailable(async () => {
  await enforceLimit(event, 'callSlotsByIp')
  const doulaId = await getCallDoulaId(usePrisma())
  return { slots: doulaId ? await getPublicSlots(usePrisma(), useRedis(), doulaId) : [] }
}))
