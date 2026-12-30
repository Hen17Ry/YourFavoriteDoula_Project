import { requireOwned, requireRole } from '../../../utils/auth'
import { countShared } from '../../../utils/notebook'
import { readClient } from '../../../utils/doulas'
import { idSchema, readQuery } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

/** Une cliente. Celle d'une autre doula répond comme une cliente qui n'existe pas. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'DOULA')
  const { id } = readQuery(event, idSchema)
  return requireOwned(event, async (doulaId) => {
    const row = await readClient(usePrisma(), doulaId, id)
    if (!row) return null
    const { timezone, calendar } = await usePrisma().user.findUniqueOrThrow({ where: { id: doulaId }, select: { timezone: true, calendar: { select: { meetingUrl: true } } } })
    return { ...row, now: new Date(), zone: timezone, meetingUrl: calendar?.meetingUrl ?? null, shared: await countShared(usePrisma(), doulaId, id) }
  })
})
