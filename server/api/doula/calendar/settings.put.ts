import { settingsSchema } from '../../../../shared/utils/calls'
import { enforceLimit, orUnavailable, requireRecentLogin, requireRole } from '../../../utils/auth'
import { saveSettings } from '../../../utils/calendar'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA')
  const settings = await readInput(event, settingsSchema)
  const current = await orUnavailable(() => usePrisma().doulaCalendar.findUnique({ where: { doulaId: userId }, select: { meetingUrl: true } }))
  // Ce lien part par e-mail aux mères : une session volée ne suffit pas pour le changer
  if (settings.meetingUrl && settings.meetingUrl !== current?.meetingUrl) await requireRecentLogin(event, 'DOULA')
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveSettings(usePrisma(), userId, settings)
    return { ok: true }
  })
})
