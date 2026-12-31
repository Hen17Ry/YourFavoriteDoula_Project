import { orUnavailable, requireRole } from '../../../utils/auth'
import { listConflicts, listPastCalls, listUpcomingCalls } from '../../../utils/calls'
import { listCallProposals } from '../../../utils/proposals'
import { mails, refreshMailTexts } from '../../../utils/mail-texts'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId, firstName } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    const db = usePrisma()
    await refreshMailTexts(db)
    const { timezone, calendar } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, calendar: { select: { doulaId: true } } } })
    const past = await listPastCalls(db, userId)
    return {
      firstName, timezone,
      /** Le modèle du mot après un appel, tel que l'administrateur l'a réglé. */
      followUp: mails.call.followUp,
      upcoming: await listUpcomingCalls(db, userId),
      past,
      /** Envoyée, acceptée ou plus valable. Rien d'autre sur la vente. */
      proposals: await listCallProposals(db, userId, past.map(({ id }) => id)),
      conflicts: calendar ? await listConflicts(db, userId) : [],
    }
  })
})
