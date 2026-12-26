import { orUnavailable, requireRole } from '../../utils/auth'
import { listUpcomingCalls } from '../../utils/calls'
import { readDoulaAgenda } from '../../utils/agenda'
import { listThreads } from '../../utils/messages'
import { usePrisma } from '../../utils/prisma'

/** Accueil de la doula : qui attend une réponse, son prochain rendez-vous, et ce qui manque pour en recevoir. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const db = usePrisma()
    const now = new Date()
    const calls = await listUpcomingCalls(db, userId, now, 4)
    const { upcoming, sessions, toMark } = await readDoulaAgenda(db, userId, now)
    const events = [
      ...calls.map(({ id, startsAt, firstName: name }) => ({ kind: 'call' as const, id, startsAt, name, url: null as string | null })),
      ...upcoming.map(({ id, startsAt, client }) => ({ kind: 'appointment' as const, id, startsAt, name: client.firstName, url: null as string | null })),
      ...sessions.filter(({ status }) => status === 'SCHEDULED').map(({ id, startsAt, cohort }) => ({ kind: 'session' as const, id, startsAt, name: cohort.name, url: `/doula/groupes/${cohort.id}` as string | null })),
    ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).slice(0, 4)
    const { timezone, calendar } = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true, calendar: { select: { readyAt: true, meetingUrl: true, _count: { select: { hours: true, exceptions: { where: { kind: 'OPEN' } } } } } } },
    })
    const hasHours = Boolean(calendar && calendar._count.hours + calendar._count.exceptions)
    return {
      firstName, timezone, now, events, toMark: toMark.length,
      waiting: (await listThreads(db, userId, now)).filter(({ waiting }) => waiting),
      ready: Boolean(calendar?.readyAt), missing: calendar?.meetingUrl ? hasHours ? null : 'hours' as const : 'link' as const,
    }
  })
})
