import { createTransport } from 'nodemailer'
import type { Transporter } from 'nodemailer'
import { getEnv } from './env'
import { spendMailPermit } from './may-send'
import type { Permit } from './may-send'

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
  /** Fichier calendrier joint. */
  calendar?: string
  headers?: Record<string, string>
}

/** Un e-mail que maySend() vient d'autoriser. Sans autorisation, sendMail() refuse. */
export interface SealedMail extends Mail { permit: Permit }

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
    attachments: calendar ? [{ filename: 'appel.ics', content: calendar, contentType: 'text/calendar; charset=utf-8; method=PUBLISH' }] : undefined,
  })
}
