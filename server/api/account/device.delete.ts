import { z } from 'zod'
import { enforceLimit, orUnavailable, requireRole } from '../../utils/auth'
import { readInput } from '../../utils/input'
import { usePrisma } from '../../utils/prisma'

const schema = z.strictObject({ endpoint: z.string().max(1000) })

/** Arrête les notifications sur cet appareil. Une adresse inconnue répond pareil : il n'y a alors rien à arrêter. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER', 'DOULA')
  const { endpoint } = await readInput(event, schema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await usePrisma().pushSubscription.deleteMany({ where: { userId, endpoint } })
    return { ok: true }
  })
})
