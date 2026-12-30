import { orUnavailable, requireRole } from '../../../utils/auth'
import { listDoulas, tellApart } from '../../../utils/doulas'
import { usePrisma } from '../../../utils/prisma'

/** L'équipe, avec son activité en nombres. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => ({ doulas: await tellApart(usePrisma(), await listDoulas(usePrisma())) }))
})
