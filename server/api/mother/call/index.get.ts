import { requireRole, orUnavailable } from '../../../utils/auth'
import { findOwnCall, getCallMoveSlots, getCallRoom, isUpcoming } from '../../../utils/calls'
import { readWord } from '../../../utils/call-notices'
import { usePrisma } from '../../../utils/prisma'
import { useRedis } from '../../../utils/redis'
import { readWaiting } from '../../../utils/waiting-call'

async function showWaiting(userId: string) {
  const waiting = await readWaiting(useRedis(), userId)
  if (!waiting) return null
  const { call: { holdId, doulaId, startsAt, phone }, timezone } = waiting
  const doula = await usePrisma().user.findUnique({ where: { id: doulaId }, select: { firstName: true } })
  return doula && { hold: holdId, startsAt, phone, timezone, doula: doula.firstName }
}

/** Son appel découverte à venir, et les heures où il peut aller. Null : rien de prévu. Aucun identifiant reçu. `waiting` : une heure à confirmer. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const call = await findOwnCall(usePrisma(), userId), word = await readWord(usePrisma(), userId)
    if (!call) return { call: null, waiting: await showWaiting(userId), word }
    const { id, startsAt, endsAt, timezone, channel, moves, doula } = call
    const canChange = isUpcoming(call)
    const move = canChange ? await getCallMoveSlots(usePrisma(), useRedis(), call) : { doulas: [], slots: [], other: false }
    return { call: { id, startsAt, endsAt, timezone, channel, moves, doula: doula.firstName, joinUrl: getCallRoom(call), now: new Date(), canChange, move }, waiting: null, word }
  })
})
