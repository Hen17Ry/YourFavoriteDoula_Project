import { z } from 'zod'
import { orUnavailable } from '../../utils/auth'
import { requireCallLink, tokenSchema } from '../../utils/call-link'
import { getCallMoveSlots, isUpcoming } from '../../utils/calls'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'
import { useRedis } from '../../utils/redis'

const schema = z.strictObject({ token: tokenSchema })

/** Montre l'appel d'un lien personnel. Ne change rien. Ni e-mail ni numéro : un lien peut être transféré par erreur. */
export default defineEventHandler(async (event) => {
  const { token } = await readInput(event, schema)
  return orUnavailable(async () => {
    const call = await requireCallLink(event, token)
    const { startsAt, endsAt, timezone, channel, status } = call
    const canChange = isUpcoming(call)
    const { firstName: doula } = await usePrisma().user.findUniqueOrThrow({ where: { id: call.doulaId }, select: { firstName: true } })
    const move = canChange ? await getCallMoveSlots(usePrisma(), useRedis(), call) : { doulas: [], slots: [], other: false }
    return { startsAt, endsAt, timezone, channel, doula, cancelled: status === 'CANCELLED', canChange, move }
  })
})
