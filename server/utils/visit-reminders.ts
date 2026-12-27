import type { PrismaClient } from '../../prisma/generated/client'
import mails from '../../i18n/mails/fr.json' with { type: 'json' }
import { isRefused, isSurelyNotSent } from './call-notices'
import type { Mail } from './mail'
import { buildMail } from './mail-templates'
import { maySend, seal } from './may-send'
import { logSecurity } from './security-log'
import type { WeeklySenders } from './weekly'

/** Une seule phrase, toujours la même. Ni type, ni lieu, ni heure, ni question : quelqu'un d'autre peut lire cet écran. */
export const buildReminderMail = (to: string, siteUrl: string): Mail =>
  buildMail(to, mails.reminder.text, [mails.reminder.text, { link: `${siteUrl}/espace`, button: mails.reminder.button }], mails.reminder.text)

const isDue = (now: Date) => ({ remindAt: { lte: now }, startsAt: { gt: now }, reminder: { not: null }, remindClaimedAt: null }) as const
export const findDueReminders = (db: PrismaClient, now: Date) => db.medicalVisit.findMany({ where: isDue(now), orderBy: { remindAt: 'asc' }, take: 500, select: { id: true } })

/** Envoie un rappel, une seule fois : il est pris dans la base avant de partir. Tout est relu ici, la pause comprise. */
export async function deliverReminder(db: PrismaClient, id: string, send: WeeklySenders, siteUrl: string, now = new Date()): Promise<'sent' | 'skipped'> {
  const { count } = await db.medicalVisit.updateMany({ where: { id, ...isDue(now) }, data: { remindClaimedAt: now } })
  if (!count) return 'skipped'
  const { reminder, user: { id: userId, email } } = await db.medicalVisit.findUniqueOrThrow({ where: { id }, select: { reminder: true, user: { select: { id: true, email: true } } } })
  const finish = () => db.medicalVisit.updateMany({ where: { id, remindClaimedAt: now }, data: { remindedAt: new Date() } })
  if (reminder === 'WEB_PUSH') {
    const permit = await maySend(db, 'visit-reminder', { userId, email, push: true }, now)
    if (permit && await send.push(userId, permit)) {
      await finish()
      return 'sent'
    }
  }
  // L'e-mail, choisi ou en secours. La décision est reprise depuis le début
  const permit = reminder && await maySend(db, 'visit-reminder', { userId, email }, now)
  if (!permit) return 'skipped'
  try {
    await send.mail(seal(buildReminderMail(email, siteUrl), permit, siteUrl))
  }
  catch (error) {
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('email_failed', { userId, reason: again ? 'reminder' : 'reminder uncertain' })
    if (!again) return 'skipped'
    await db.medicalVisit.updateMany({ where: { id, remindClaimedAt: now }, data: { remindClaimedAt: null } })
    // Sans la cause : elle peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await finish()
  return 'sent'
}
