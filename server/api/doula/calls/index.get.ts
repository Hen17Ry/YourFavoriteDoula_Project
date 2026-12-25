import { orUnavailable, requireRole } from '../../../utils/auth'
import { listConflicts, listPastCalls, listUpcomingCalls } from '../../../utils/calls'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  return orUnavailable(async () => {
    const db = usePrisma()
    const { timezone, calendar } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, calendar: { select: { meetingUrl: true } } } })
    return {
      timezone,
      meetingUrl: calendar?.meetingUrl ?? null,
      upcoming: await listUpcomingCalls(db, userId),
      past: await listPastCalls(db, userId),
      conflicts: calendar ? await listConflicts(db, userId) : [],
    }
  })
})
