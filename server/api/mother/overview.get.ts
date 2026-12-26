import { orUnavailable, requireRole } from '../../utils/auth'
import { findNext, readMotherAgenda } from '../../utils/agenda'
import { findCare } from '../../utils/care'
import { countUnread } from '../../utils/messages'
import { usePrisma } from '../../utils/prisma'

/** Accueil de la mère : son accompagnement en cours. Les modules viennent de /api/program. */
export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'MOTHER')
  return orUnavailable(async () => {
    const db = usePrisma(), now = new Date()
    const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
    // Lu dans l'accès, comme le programme : les deux moitiés de la page disent toujours la même chose
    const care = await findCare(db, userId, now)
    return {
      firstName, timezone, now,
      current: care ? { doula: care.doula.firstName, next: findNext(await readMotherAgenda(db, userId, now)), unread: await countUnread(db, userId, now) } : null,
      isLate: await db.payment.count({ where: { order: { userId }, status: 'FAILED' } }) > 0,
    }
  })
})
