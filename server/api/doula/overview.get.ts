import { orUnavailable, requireRole } from '../../utils/auth'
import { listPastCalls, listUpcomingCalls } from '../../utils/calls'
import { readDoulaAgenda } from '../../utils/agenda'
import { listClients } from '../../utils/doulas'
import { listThreads } from '../../utils/messages'
import { usePrisma } from '../../utils/prisma'
import { listCallProposals } from '../../utils/proposals'
import { getLocalDay } from '../../../shared/utils/zones'

const DAY = 86_400_000
/** Aujourd'hui : son prochain rendez-vous, sa journée, ce qui attend un geste d'elle, puis les mères qu'elle suit. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const db = usePrisma(), now = new Date()
    const { timezone, calendar } = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true, calendar: { select: { readyAt: true, meetingUrl: true, _count: { select: { hours: true, exceptions: { where: { kind: 'OPEN' } } } } } } },
    })
    const meetingUrl = calendar?.meetingUrl ?? null
    const past = await listPastCalls(db, userId, now)
    const { upcoming, sessions, toMark, past: marked } = await readDoulaAgenda(db, userId, now)
    const { clients, cohorts } = await listClients(db, userId, now)
    const enrolled = new Map(cohorts.map(cohort => [cohort.id, cohort.enrolled]))
    const calls = [...past.filter(({ status }) => status !== 'CANCELLED'), ...await listUpcomingCalls(db, userId, now, 20)]
    const events = [
      ...calls.map(({ id, startsAt, endsAt, firstName: name, channel }) => ({ kind: 'call' as const, id, startsAt, endsAt, name, people: null as number | null, joinUrl: channel === 'VIDEO' ? meetingUrl : null, to: '/doula/agenda/appels' })),
      ...[...marked.filter(({ status }) => status !== 'CANCELLED'), ...toMark, ...upcoming].map(({ id, startsAt, endsAt, client }) => ({ kind: 'appointment' as const, id, startsAt, endsAt, name: client.firstName, people: null, joinUrl: meetingUrl, to: `/doula/mamans/${client.id}` })),
      ...sessions.filter(({ status }) => status === 'SCHEDULED').map(({ id, startsAt, endsAt, cohort, meetingUrl: joinUrl }) => ({ kind: 'session' as const, id, startsAt, endsAt, name: cohort.name, people: enrolled.get(cohort.id) ?? null, joinUrl, to: `/doula/groupes/${cohort.id}` })),
    ].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    const today = getLocalDay(now.getTime(), timezone)
    // Un appel fini : noter ce qui s'est passé, puis proposer une formule ou dire que ce n'est pas adapté. Un mois plus tard, on n'en parle plus
    const proposals = await listCallProposals(db, userId, past.map(({ id }) => id))
    const toConclude = past.filter(({ id, status, endsAt, notSuitableAt }) => endsAt <= now && now.getTime() - endsAt.getTime() < 30 * DAY && !notSuitableAt && !proposals[id] && (status === 'BOOKED' || status === 'COMPLETED'))
    const nextOf = new Map([...upcoming].reverse().map(({ client, startsAt }) => [client.id, startsAt]))
    const hasHours = Boolean(calendar && calendar._count.hours + calendar._count.exceptions)
    return {
      firstName, timezone, now,
      next: events.find(({ endsAt }) => endsAt > now) ?? null,
      day: events.filter(({ startsAt }) => getLocalDay(startsAt.getTime(), timezone) === today),
      toMark: toMark.length,
      toConclude: toConclude.map(({ id, firstName: name, startsAt }) => ({ id, firstName: name, startsAt })),
      waiting: (await listThreads(db, userId, now)).filter(({ waiting }) => waiting).map(({ id, firstName: name, waitingSince, isLate }) => ({ id, firstName: name, waitingSince, isLate })),
      clients: clients.slice(0, 6).map(({ id, firstName: name, isPaused, cohort, offer }) => ({ id, firstName: name, isPaused, program: cohort ?? offer, next: nextOf.get(id) ?? null })),
      clientCount: clients.length,
      ready: Boolean(calendar?.readyAt), missing: meetingUrl ? hasHours ? null : 'hours' as const : 'link' as const,
    }
  })
})
