import { setTimeout as sleep } from 'node:timers/promises'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

/** Un e-mail prêt, tel que le service d'envoi le reçoit. */
export interface OutgoingMail {
  from: string
  replyTo?: string
  to: string
  subject: string
  text: string
  html: string
  headers?: Record<string, string>
  attachments: { filename: string, content: Buffer, contentType: string, cid?: string }[]
  /** Le même message, essayé deux fois avec la même clé, ne part qu'une fois. Gardée 24 heures par le service. */
  key: string
  /** Faux : la clé change à chaque essai de la file. Dans le doute, le message ne repart pas. */
  isRepeatable: boolean
}

/**
 * `responseCode` se lit comme en SMTP, pour que chaque file décide pareil : moins de 500, un nouvel essai est sûr ; 500 ou plus, cet
 * e-mail ne partira jamais. Le message ne porte jamais celui du service : il peut contenir une adresse.
 */
export class MailError extends Error {
  constructor(readonly code: string, readonly responseCode?: number) {
    super('Envoi impossible')
  }
}

const RETRY = { attempts: 3, waitMs: 700, timeoutMs: 8000 }
/** Réponses qui parlent de cet e-mail, et non du service : le renvoyer ne changerait rien. */
const REFUSED = [400, 413, 422]

/** Resend, par son API : https://resend.com/docs/api-reference/emails/send-email. Rien d'autre du site ne connaît ce service. */
export function createResend({ key, url = 'https://api.resend.com', waitMs = RETRY.waitMs }: { key: string, url?: string, waitMs?: number }) {
  return async ({ from, replyTo, to, subject, text, html, headers, attachments, key: idempotencyKey, isRepeatable }: OutgoingMail): Promise<void> => {
    const body = JSON.stringify({
      from, to: [to], subject, text, html, headers, reply_to: replyTo,
      attachments: attachments.map(({ filename, content, contentType, cid }) => ({ filename, content: content.toString('base64'), content_type: contentType, content_id: cid })),
    })
    let last = new MailError('EUNKNOWN', 421)
    for (let attempt = 1; attempt <= RETRY.attempts; attempt++) {
      if (attempt > 1) await sleep(waitMs * attempt)
      const response = await fetch(`${url}/emails`, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(RETRY.timeoutMs),
        headers: { 'authorization': `Bearer ${key}`, 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
      }).catch(() => null)
      if (response?.ok) return void await response.body?.cancel()
      if (!response) {
        last = new MailError('ENETWORK', isRepeatable ? 421 : undefined)
        continue
      }
      const name = await response.json().then((data: { name?: unknown }) => typeof data.name === 'string' && /^\w{1,60}$/.test(data.name) ? data.name : 'unknown', () => 'unknown')
      // Déjà parti avec cette clé, sous une forme un peu différente : il ne part pas deux fois
      if (name === 'invalid_idempotent_request') return
      if (REFUSED.includes(response.status)) throw new MailError(name, 550)
      last = new MailError(name, isRepeatable || response.status < 500 ? 421 : undefined)
      // Clé refusée, domaine non vérifié ou limite atteinte : insister tout de suite ne sert à rien
      if (response.status === 401 || response.status === 403 || name.endsWith('quota_exceeded')) break
    }
    throw last
  }
}

const eventSchema = z.object({
  type: z.string().max(60),
  created_at: z.iso.datetime({ offset: true }),
  data: z.object({ to: z.array(z.string().max(320)).max(50), bounce: z.object({ type: z.string().max(40) }).optional() }),
})
export interface MailEvent { id: string, kind: 'BOUNCED' | 'COMPLAINED' | 'FAILED' | 'DELIVERED', isPermanent: boolean, to: string, at: Date }
const KINDS: Record<string, MailEvent['kind']> = { 'email.bounced': 'BOUNCED', 'email.suppressed': 'BOUNCED', 'email.complained': 'COMPLAINED', 'email.failed': 'FAILED', 'email.delivered': 'DELIVERED' }
const TOLERANCE = 5 * 60_000

/**
 * Un événement signé (format Svix) : `null` si la signature, l'heure ou la forme n'est pas bonne ; `other` s'il ne nous concerne pas.
 * L'heure empêche de rejouer plus tard un événement copié.
 */
export function verifyMailEvent(body: string, headers: { id?: string, timestamp?: string, signature?: string }, secret: string, now = Date.now()): MailEvent | 'other' | null {
  const { id, timestamp, signature } = headers
  if (!id || !/^[\w-]{1,100}$/.test(id) || !timestamp || !/^\d{1,12}$/.test(timestamp) || !signature) return null
  if (Math.abs(now - Number(timestamp) * 1000) > TOLERANCE) return null
  const expected = createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`${id}.${timestamp}.${body}`).digest()
  const isSigned = signature.slice(0, 2000).split(' ').some((part) => {
    const given = part.startsWith('v1,') ? Buffer.from(part.slice(3), 'base64') : null
    return given?.length === expected.length && timingSafeEqual(given, expected)
  })
  if (!isSigned) return null
  let json: unknown
  try {
    json = JSON.parse(body)
  }
  catch {
    return null
  }
  const event = eventSchema.safeParse(json).data
  const kind = event && KINDS[event.type], to = event?.data.to[0]
  if (!event || !kind || !to) return 'other'
  const isPermanent = kind === 'COMPLAINED' || event.type === 'email.suppressed' || event.data.bounce?.type === 'Permanent'
  return { id, kind, isPermanent, to: (/<([^<>]+)>/.exec(to)?.[1] ?? to).trim().toLowerCase(), at: new Date(event.created_at) }
}
