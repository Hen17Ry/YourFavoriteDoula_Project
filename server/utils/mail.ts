import { createTransport } from 'nodemailer'
import type { Transporter } from 'nodemailer'
import { getEnv } from './env'
import { spendMailPermit } from './may-send'
import type { Permit } from './may-send'
import { buildCalendar } from '../../shared/utils/calendar'
import type { CalendarEvent } from '../../shared/utils/calendar'

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
  /** Invitation jointe : ajoute, remplace ou retire le rendez-vous dans le calendrier. */
  calendar?: { method: 'REQUEST' | 'CANCEL', event: CalendarEvent }
  headers?: Record<string, string>
}

/** Un e-mail que maySend() vient d'autoriser. Sans autorisation, sendMail() refuse. */
export interface SealedMail extends Mail { permit: Permit }

/** « Nom <adresse> » ou « adresse ». */
const getAddress = (from: string) => /<([^<>]+)>/.exec(from)?.[1] ?? from.trim()

let transport: Transporter | undefined

/** Seul point d'envoi : pour changer de fournisseur, changer MAIL_URL ou cette fonction. */
export async function sendMail(mail: SealedMail): Promise<void> {
  spendMailPermit(mail)
  const { MAIL_URL, MAIL_FROM } = getEnv()
  const { hostname, port, protocol, username, password } = new URL(MAIL_URL)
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
  const { to, subject, text, html, headers, calendar } = mail
  await transport.sendMail({
    from: MAIL_FROM,
    to, subject, text, html, headers,
    icalEvent: calendar ? { method: calendar.method, filename: 'rendez-vous.ics', content: buildCalendar(calendar.event, { method: calendar.method, organizer: getAddress(MAIL_FROM), attendee: to }) } : undefined,
  })
}
