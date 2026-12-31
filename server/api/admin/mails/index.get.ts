import { orUnavailable, requireRole } from '../../../utils/auth'
import { readZone } from '../../../utils/admin'
import { getEnv } from '../../../utils/env'
import { listMailRefusals, readMailUsage } from '../../../utils/mail-events'
import { listMailTexts } from '../../../utils/mail-texts'
import { usePrisma } from '../../../utils/prisma'
import { readSettings } from '../../../utils/settings'

/** Les textes d'e-mails modifiables, les délais des rappels, et ce que dit le service d'envoi. */
export default defineEventHandler(async (event) => {
  const { userId } = await requireRole(event, 'ADMIN')
  return orUnavailable(async () => {
    const { firstReminderHours, lastReminderMinutes, pushReminderMinutes, replyEmail, contactEmail } = await readSettings(usePrisma())
    const { MAIL_PROVIDER, MAIL_DAILY_LIMIT, MAIL_MONTHLY_LIMIT } = getEnv()
    return {
      sending: {
        replyEmail, contactEmail, zone: await readZone(usePrisma(), userId), refusals: await listMailRefusals(usePrisma()),
        /** Null : e-mails d'essai, rien ne se compte. */
        usage: MAIL_PROVIDER === 'resend' ? await readMailUsage(usePrisma(), { daily: MAIL_DAILY_LIMIT, monthly: MAIL_MONTHLY_LIMIT }) : null,
      },
      texts: await listMailTexts(usePrisma()), firstReminderHours, lastReminderMinutes, pushReminderMinutes,
    }
  })
})
