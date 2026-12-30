import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { addDays, fromLocal, getLocalDay } from '../../shared/utils/zones'
import { listOrphans } from './departure'
import { listHelp } from './help'
import { readMessageTotals } from './message-totals'
import { countSales, listSales } from './sales'
import { listContents } from './contents/tasks'
import { currentCohort, currentEnrollment, listBookableDoulas, listDoulas, tellApart } from './doulas'

/** Fuseau de l'administrateur : toutes les heures de son espace s'y lisent. */
export const readZone = async (db: PrismaClient | Prisma.TransactionClient, userId: string) => (await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })).timezone

/** Ce qui attend une décision, puis quelques nombres. Aucune donnée de santé, aucun message. */
export async function readOverview(db: PrismaClient, userId: string, now = new Date()) {
  const timezone = await readZone(db, userId)
  const today = getLocalDay(now.getTime(), timezone)
  const tomorrow = new Date(fromLocal(addDays(today, 1), 0, timezone))
  const nextWeek = new Date(fromLocal(addDays(today, 7), 0, timezone))
  const doulas = await tellApart(db, await listDoulas(db, now))
  const booked = (until: Date) => db.discoveryCall.count({ where: { status: 'BOOKED', startsAt: { gt: now, lt: until } } })
  const open = await db.cohort.findMany({ where: { status: 'OPEN', startsAt: { gt: now } }, select: { capacity: true, _count: { select: { enrollments: { where: { status: { not: 'ENDED' } } } } } } })
  const monthStart = new Date(fromLocal(`${today.slice(0, 7)}-01`, 0, timezone)), month = new Date(now.getTime() - 30 * 86_400_000)
  const received = await db.payment.groupBy({ by: ['currency'], where: { status: 'PAID', paidAt: { gte: monthStart } }, _sum: { amountCents: true } })
  const pick = ({ id, firstName, twin }: { id: string, firstName: string, twin?: string }) => ({ id, firstName, twin })
  return {
    timezone, now,
    sales: await countSales(db, now),
    /** Les ventes à régler, une par une : le prénom et le problème, comme dans « Ventes ». */
    toSolve: (await listSales(db, { state: 'todo', page: 0 }, now)).sales.slice(0, 5).map(({ id, client, attention, isPaused }) => ({ id, client, attention, isPaused })),
    /** Relus et approuvés, pas encore en ligne. */
    toPublish: (await listContents(db)).filter(({ state, isOnline, hasChanges }) => state === 'APPROVED' && (!isOnline || hasChanges)).slice(0, 5).map(({ id, name }) => ({ id, name })),
    team: doulas.filter(({ status }) => status === 'ACTIVE').map(({ id, firstName, twin, clients, cohorts, upcomingCalls, missing }) => ({ id, firstName, twin, clients, cohorts, upcomingCalls, missing })),
    received: received.map(({ currency, _sum }) => ({ currency, amount: _sum.amountCents ?? 0 })),
    /** Trente derniers jours : de l'appel à l'inscription. */
    funnel: {
      calls: await db.discoveryCall.count({ where: { status: 'COMPLETED', startsAt: { gt: month, lte: now } } }),
      proposals: await db.proposal.count({ where: { createdAt: { gt: month } } }),
      enrollments: await db.enrollment.count({ where: { createdAt: { gt: month }, orderId: { not: null } } }),
    },
    /** Des doulas demandent de l'aide. Ni la cliente, ni le sujet. */
    help: await listHelp(db),
    /** Un nombre et une durée, jamais un texte ni un prénom. */
    waiting: await readMessageTotals(db, now),
    ...await listOrphans(db, now),
    invitations: doulas.filter(doula => doula.status === 'INVITED' && doula.invitationExpired).map(pick),
    unready: doulas.flatMap(({ missing, ...doula }) => missing ? [{ ...pick(doula), missing }] : []),
    /** Plus personne ne peut réserver. */
    nobody: !(await listBookableDoulas(db)).length,
    numbers: {
      callsToday: await booked(tomorrow),
      callsWeek: await booked(nextWeek),
      doulas: doulas.filter(doula => doula.status === 'ACTIVE').length,
      clients: await db.enrollment.count({ where: currentEnrollment(now) }),
      cohorts: await db.cohort.count({ where: { status: { not: 'DRAFT' }, ...currentCohort(now) } }),
      places: open.reduce((sum, { capacity, _count }) => sum + Math.max(0, capacity - _count.enrollments), 0),
    },
  }
}
