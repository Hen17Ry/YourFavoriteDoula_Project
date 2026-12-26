import { orUnavailable, requireRole } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'
import { MIN_GROUP, readTotals } from '../../utils/program-totals'

/** Des totaux par module, arrondis, à partir de cinq mères. Jamais une personne. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => ({ min: MIN_GROUP, totals: await readTotals(usePrisma()) }))
})
