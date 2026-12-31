import { orUnavailable, requireRole } from '../../../utils/auth'
import { listMailTexts } from '../../../utils/mail-texts'
import { usePrisma } from '../../../utils/prisma'
import { readSettings } from '../../../utils/settings'

/** Les textes d'e-mails modifiables, et les délais des rappels. */
export default defineEventHandler(async (event) => {
  await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const { firstReminderHours, lastReminderMinutes, pushReminderMinutes } = await readSettings(usePrisma())
    return { texts: await listMailTexts(usePrisma()), firstReminderHours, lastReminderMinutes, pushReminderMinutes }
  })
})
