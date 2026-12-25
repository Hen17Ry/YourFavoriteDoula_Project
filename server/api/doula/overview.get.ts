import { orUnavailable, requireRole } from '../../utils/auth'
import { listUpcomingCalls } from '../../utils/calls'
import { usePrisma } from '../../utils/prisma'

/** Accueil de la doula : ses prochains appels, et ce qui manque pour en recevoir. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const db = usePrisma()
    const calls = await listUpcomingCalls(db, userId, new Date(), 4)
    const { timezone, calendar } = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true, calendar: { select: { readyAt: true, meetingUrl: true, _count: { select: { hours: true, exceptions: { where: { kind: 'OPEN' } } } } } } },
    })
    const hasHours = Boolean(calendar && calendar._count.hours + calendar._count.exceptions)
    return { firstName, timezone, calls, ready: Boolean(calendar?.readyAt), missing: calendar?.meetingUrl ? hasHours ? null : 'hours' as const : 'link' as const }
  })
})
