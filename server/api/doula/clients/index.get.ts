import { orUnavailable, requireRole } from '../../../utils/auth'
import { listClients } from '../../../utils/doulas'
import { usePrisma } from '../../../utils/prisma'

/** Clientes et groupes de cette doula, et d'elle seule. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const { timezone } = await usePrisma().user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
    return { timezone, ...await listClients(usePrisma(), userId) }
  })
})
