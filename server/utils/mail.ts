import { randomUUID } from 'node:crypto'
import { createTransport } from 'nodemailer'
import type { Transporter } from 'nodemailer'
import { buildCalendar } from '../../shared/utils/calendar'
import type { CalendarEvent } from '../../shared/utils/calendar'
import { getEnv } from './env'
import { countMail } from './mail-events'
import { MAIL_LOGO } from './mail-logo'
import { createResend } from './mail-provider'
import type { OutgoingMail } from './mail-provider'
import { spendMailPermit } from './may-send'
import type { Permit } from './may-send'
import { usePrisma } from './prisma'
import { readReplyEmail } from './settings'

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
  /** Invitation jointe : ajoute, remplace ou retire le rendez-vous dans le calendrier. */
  calendar?: { method: 'REQUEST' | 'CANCEL', event: CalendarEvent }
  headers?: Record<string, string>
}

/** Un e-mail que maySend() vient d'autoriser. Sans autorisation, sendMail() refuse. `key` : numéro du message en base, le même à chaque essai. */
export interface SealedMail extends Mail { permit: Permit, key?: string }

/** « Nom <adresse> » ou « adresse ». */
const getAddress = (from: string) => /<([^<>]+)>/.exec(from)?.[1] ?? from.trim()

let transport: Transporter | undefined

/** Mailpit sur cette machine, ou un serveur d'e-mail ordinaire. */
async function sendWithSmtp({ attachments, replyTo, key: _, ...mail }: OutgoingMail, calendar: { method: string, content: string } | null): Promise<void> {
  const { hostname, port, protocol, username, password } = new URL(getEnv().MAIL_URL)
  const secure = protocol === 'smtps:'
  transport ??= createTransport({
    host: hostname,
    port: Number(port) || (secure ? 465 : 587),
    secure,
    // Hors de cette machine, jamais d'e-mail en clair sur le réseau.
    requireTLS: !secure && !['127.0.0.1', 'localhost'].includes(hostname),
    auth: username ? { user: decodeURIComponent(username), pass: decodeURIComponent(password) } : undefined,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10_000,
  })
  await transport.sendMail({ ...mail, replyTo, attachments: attachments.filter(({ cid }) => cid), icalEvent: calendar ? { ...calendar, filename: 'rendez-vous.ics' } : undefined })
}

/** Ce qui part vraiment : expéditeur, adresse de réponse, logo et invitation joints. */
export function toOutgoing(mail: Mail & { key?: string }, { from, replyTo }: { from: string, replyTo: string | null }) {
  const { to, subject, text, html, headers, calendar } = mail
  const content = calendar ? buildCalendar(calendar.event, { method: calendar.method, organizer: getAddress(from), attendee: to }) : null
  const outgoing: OutgoingMail = {
    from, to, subject, text, html, headers, replyTo: replyTo ?? undefined, key: mail.key ?? randomUUID(), isRepeatable: Boolean(mail.key),
    attachments: [
      { filename: 'logo.png', content: Buffer.from(MAIL_LOGO.base64, 'base64'), contentType: 'image/png', cid: 'logo' },
      ...content ? [{ filename: 'rendez-vous.ics', content: Buffer.from(content), contentType: `text/calendar; charset=utf-8; method=${calendar!.method}` }] : [],
    ],
  }
  return { outgoing, calendar: content ? { method: calendar!.method, content } : null }
}

/** Seul point d'envoi. MAIL_PROVIDER choisit le service ; Mailpit reste le choix sur cette machine et dans les tests. */
export async function sendMail(mail: SealedMail): Promise<void> {
  spendMailPermit(mail)
  const { MAIL_PROVIDER, MAIL_FROM, RESEND_FROM, RESEND_API_KEY, MAIL_DAILY_LIMIT, MAIL_MONTHLY_LIMIT } = getEnv()
  const isResend = MAIL_PROVIDER === 'resend'
  const { outgoing, calendar } = toOutgoing(mail, { from: isResend ? RESEND_FROM : MAIL_FROM, replyTo: await readReplyEmail(usePrisma()) })
  if (!isResend) return sendWithSmtp(outgoing, calendar)
  // Base en panne : un code de connexion part quand même, sans être compté
  await countMail(usePrisma(), mail.permit.type, { daily: MAIL_DAILY_LIMIT, monthly: MAIL_MONTHLY_LIMIT }).catch((error: { code?: unknown }) => {
    if (error?.code === 'EQUOTA') throw error
  })
  await createResend({ key: RESEND_API_KEY! })(outgoing)
}
