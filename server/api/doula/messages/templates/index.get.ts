import { orUnavailable, requireRole } from '../../../../utils/auth'
import { usePrisma } from '../../../../utils/prisma'
import { listTemplates } from '../../../../utils/reply-templates'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => ({ templates: await listTemplates(usePrisma(), userId) }))
})
