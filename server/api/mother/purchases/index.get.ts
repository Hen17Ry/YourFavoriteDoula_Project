import { orUnavailable, requireRole } from '../../../utils/auth'
import { isLivePayment } from '../../../utils/payments'
import { usePrisma } from '../../../utils/prisma'
import { readPurchases } from '../../../utils/sales'

/** Ses achats, ses reçus et ses échéances. Seulement les siens. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => ({ ...await readPurchases(usePrisma(), userId), isTest: !isLivePayment() }))
})
