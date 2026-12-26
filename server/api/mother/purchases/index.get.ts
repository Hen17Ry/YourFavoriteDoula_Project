import { orUnavailable, requireRole } from '../../../utils/auth'
import { usePrisma } from '../../../utils/prisma'
import { readPurchases } from '../../../utils/sales'

/** Ses achats, ses reçus et ses échéances. Seulement les siens. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(() => readPurchases(usePrisma(), userId))
})
