import type { H3Event } from 'h3'
import { getEnv } from './env'
import { sendMail } from './mail'
import type { Mail } from './mail'
import { buildNoticeMail } from './mail-templates'
import type { Notice } from './mail-templates'
import { maySend, seal } from './may-send'
import type { SendType } from './may-send'
import { usePrisma } from './prisma'
import { logSecurity } from './security-log'

/** Un envoi direct, sans passer par le worker. La décision est la même : maySend(). */
export async function sendNow(type: SendType, userId: string | null, mail: Mail): Promise<void> {
  const permit = await maySend(usePrisma(), type, { userId, email: mail.to })
  if (permit) await sendMail(seal(mail, permit, getEnv().APP_URL))
}

/** Envoie après la réponse. Un échec est noté, sans annuler l'action déjà faite. */
export function sendLater(event: H3Event, type: SendType, userId: string, mail: Mail): void {
  event.waitUntil(sendNow(type, userId, mail).catch((error: { code?: unknown }) => {
    const reason = typeof error?.code === 'string' && /^\w+$/.test(error.code) ? error.code : 'error'
    logSecurity('email_failed', { userId, reason })
  }))
}

export function notify(event: H3Event, user: { userId: string, email: string, firstName: string }, notice: Notice): void {
  sendLater(event, 'security-notice', user.userId, buildNoticeMail(user.email, user.firstName, notice))
}
