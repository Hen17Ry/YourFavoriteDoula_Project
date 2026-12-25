import { orUnavailable, requireRole } from '../../../utils/auth'
import { readCalendar } from '../../../utils/calendar'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  return orUnavailable(() => readCalendar(usePrisma(), userId))
})
