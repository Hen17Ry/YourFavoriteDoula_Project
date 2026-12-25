import { settingsSchema } from '../../../../shared/utils/calls'
import { enforceLimit, orUnavailable, requireRole } from '../../../utils/auth'
import { saveSettings } from '../../../utils/calendar'
import { readInput } from '../../../utils/input'
import { usePrisma } from '../../../utils/prisma'

export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'DOULA', 'ADMIN')
  const settings = await readInput(event, settingsSchema)
  return orUnavailable(async () => {
    await enforceLimit(event, 'writeByUser', userId)
    await saveSettings(usePrisma(), userId, settings)
    return { ok: true }
  })
})
