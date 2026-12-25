import { orUnavailable, requireRole } from '../../../utils/auth'
import { readZone } from '../../../utils/admin'
import { listCohorts } from '../../../utils/cohorts'
import { usePrisma } from '../../../utils/prisma'

/** Les groupes : des nombres, jamais les prénoms des mères. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  return orUnavailable(async () => ({ timezone: await readZone(usePrisma(), userId), ...await listCohorts(usePrisma()) }))
})
