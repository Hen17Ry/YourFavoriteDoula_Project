import { requireRole, orUnavailable } from '../../../utils/auth'
import { findOwnCall, getCallMoveSlots, isUpcoming } from '../../../utils/calls'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'

/** Son appel découverte à venir, et les heures où il peut aller. Null : rien de prévu. Aucun identifiant reçu. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const call = await findOwnCall(usePrisma(), userId)
    if (!call) return { call: null }
    const { id, startsAt, endsAt, timezone, channel, moves, doula } = call
    const canChange = isUpcoming(call)
    const move = canChange ? await getCallMoveSlots(usePrisma(), useRedis(), call) : { doulas: [], slots: [], other: false }
    return { call: { id, startsAt, endsAt, timezone, channel, moves, doula: doula.firstName, canChange, move } }
  })
})
