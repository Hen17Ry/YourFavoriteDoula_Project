import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { readHelp } from '../../../utils/help'
import { listThreads } from '../../../utils/messages'
import { usePrisma } from '../../../utils/prisma'

/** Ses conversations, la plus longue attente d'abord. Aucun texte ici : il se lit dans la conversation. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  return orUnavailable(async () => {
    await enforceLimit(event, 'threadByUser', userId)
    const db = usePrisma()
    const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
    return { now: new Date(), timezone, threads: await listThreads(db, userId), help: await readHelp(db, userId) }
  })
})
