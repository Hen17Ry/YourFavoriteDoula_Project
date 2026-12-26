import { orUnavailable, requireRole } from '../../utils/auth'
import { usePrisma } from '../../utils/prisma'

/** Accueil de la mère : son accompagnement en cours. Les modules viennent de /api/program. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const db = usePrisma(), now = new Date()
    const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
    // Lu dans l'accès, comme le programme : les deux moitiés de la page disent toujours la même chose
    const accesses = await db.enrollment.findMany({
      where: { userId, status: { in: ['ACTIVE', 'SUSPENDED'] }, endsAt: { gt: now } }, orderBy: { endsAt: 'desc' },
      select: { status: true, doula: { select: { firstName: true } }, cohort: { select: { sessions: { where: { endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true } } } } },
    })
    const current = accesses.find(({ status }) => status === 'ACTIVE') ?? accesses[0]
    const sessions = accesses.filter(({ status }) => status === 'ACTIVE').flatMap(({ cohort }) => cohort?.sessions ?? [])
    return {
      firstName, timezone,
      current: current ? { doula: current.doula.firstName, next: sessions.map(({ startsAt }) => startsAt).sort((a, b) => a.getTime() - b.getTime())[0] ?? null } : null,
      isLate: await db.payment.count({ where: { order: { userId }, status: 'FAILED' } }) > 0,
    }
  })
})
