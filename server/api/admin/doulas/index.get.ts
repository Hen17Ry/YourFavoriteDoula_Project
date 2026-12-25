import { orUnavailable, requireRole } from '../../../utils/auth'
import { listDoulas } from '../../../utils/doulas'
import { usePrisma } from '../../../utils/prisma'

/** L'équipe, avec son activité en nombres. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => ({ doulas: await listDoulas(usePrisma()) }))
})
