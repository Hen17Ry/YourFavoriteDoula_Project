import { orUnavailable, requireRole } from '../../utils/auth'
import { findNext, readMotherAgenda } from '../../utils/agenda'
import { findCare } from '../../utils/care'
import { countUnread } from '../../utils/messages'
import { suggestNotebook } from '../../utils/notebook'
import { getEnv } from '../../utils/env'
import { usePrisma } from '../../utils/prisma'
import { readSituation } from '../../utils/situation'
import { readWeekly } from '../../utils/weekly'
import { readPath } from '../../utils/weekly-rules'

/** Accueil de la mère : où elle en est, puis son accompagnement en cours. Les modules viennent de /api/program. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const db = usePrisma(), now = new Date()
    const { timezone, journey } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, journey: { select: { dueDate: true, birthDate: true, pausedAt: true } } } })
    // Lu dans l'accès, comme le programme : les deux moitiés de la page disent toujours la même chose
    const care = await findCare(db, userId, now)
    const agenda = care ? await readMotherAgenda(db, userId, now) : null
    return {
      situation: await readSituation(db, userId, now), path: readPath(journey, timezone, now),
      weekly: await readWeekly(db, userId, getEnv().APP_URL, now),
      firstName, timezone, now, notebook: await suggestNotebook(db, userId, now),
      current: care ? { doula: care.doula.firstName, next: findNext(agenda!), toBook: agenda!.booking?.state === 'open' ? agenda!.booking.bookable : 0, unread: await countUnread(db, userId, now) } : null,
      isLate: await db.payment.count({ where: { order: { userId }, status: 'FAILED' } }) > 0,
    }
  })
})
