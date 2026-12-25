import { orUnavailable, requireRole } from '../../../utils/auth'
import { listOffers } from '../../../utils/offers'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => ({ offers: await listOffers(usePrisma()) }))
})
