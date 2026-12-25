import type { H3Event } from 'h3'
import { sendMail } from './mail'
import type { Mail } from './mail'
import { buildNoticeMail } from './mail-templates'
import type { Notice } from './mail-templates'
import { logSecurity } from './security-log'

/** Envoie après la réponse. Un échec est noté, sans annuler l'action déjà faite. */
export function sendLater(event: H3Event, userId: string, mail: Mail): void {
  event.waitUntil(sendMail(mail).catch((error: { code?: unknown }) => {
    const reason = typeof error?.code === 'string' && /^\w+$/.test(error.code) ? error.code : 'error'
    logSecurity('email_failed', { userId, reason })
  }))
}

export function notify(event: H3Event, user: { userId: string, email: string, firstName: string }, notice: Notice): void {
  sendLater(event, user.userId, buildNoticeMail(user.email, user.firstName, notice))
}
