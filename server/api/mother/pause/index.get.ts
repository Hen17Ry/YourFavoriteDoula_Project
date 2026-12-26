import { orUnavailable, requireRole } from '../../../utils/auth'
import { findCare } from '../../../utils/care'
import { readJourney } from '../../../utils/account'
import { currentEnrollment } from '../../../utils/doulas'
import { readPause } from '../../../utils/pause'
import { usePrisma } from '../../../utils/prisma'

/** Sa pause, et ce que la page doit dire avant ou pendant. Jamais de raison : elle n'est ni demandée, ni gardée. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const db = usePrisma(), now = new Date()
    const care = await findCare(db, userId, now)
    const { country, timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { country: true, timezone: true } })
    return {
      pause: await readPause(db, userId), country, timezone,
      doula: care?.doula.staffStatus === 'ACTIVE' ? care.doula.firstName : null,
      hasGroup: await db.enrollment.count({ where: { userId, cohortId: { not: null }, ...currentEnrollment(now) } }) > 0,
      /** À garder ou à annuler, depuis la page des rendez-vous. */
      next: (await db.appointment.findMany({ where: { enrollment: { userId, ...currentEnrollment(now) }, status: 'SCHEDULED', endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true } })),
      hasDates: (await readJourney(db, userId)).consent,
      hasPayments: await db.payment.count({ where: { order: { userId, status: 'PARTIALLY_PAID' }, status: { in: ['PENDING', 'FAILED'] } } }) > 0,
    }
  })
})
