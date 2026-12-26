import { orUnavailable, requireRole } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { readPurchases } from '../../utils/sales'

/** Accueil de la mère : son accompagnement en cours. Le programme arrive aux étapes suivantes. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const { purchases, timezone } = await readPurchases(usePrisma(), userId)
    const current = purchases.find(({ access }) => access && access.status !== 'ENDED')
    return {
      firstName, timezone,
      current: current ? { offer: current.offer, doula: current.access!.doula, next: current.access!.sessions[0]?.startsAt ?? null, endsAt: current.access!.endsAt } : null,
      isLate: purchases.some(({ payments }) => payments.some(({ status }) => status === 'FAILED')),
    }
  })
})
