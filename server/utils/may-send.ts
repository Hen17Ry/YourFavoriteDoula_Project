import type { AccountNoticeKind, AgendaNoticeKind, CallNoticeKind, PrismaClient, SaleNoticeKind } from '../../prisma/generated/client'
import { mails } from './mail-texts'
import type { Mail, SealedMail } from './mail'
import { addFooter } from './mail-templates'
import { checkWeekly } from './weekly-rules'

export type SendType
  = | 'login' | 'signup' | 'identity' | 'email-change' | 'security-notice' | 'invitation' | 'access-ended' | 'call-limit' | 'hour-freed'
    | `call:${CallNoticeKind}` | `account:${AccountNoticeKind}` | `sale:${SaleNoticeKind}`
    | `appointment:${AgendaNoticeKind}` | `session:${Exclude<AgendaNoticeKind, 'MISSED' | 'HANDED_OVER'>}` | 'weekly' | 'visit-reminder'

interface SendRule {
  /** Pendant la pause d'une mère. `contact` : seulement si elle accepte que sa doula lui écrive. */
  pause: 'keep' | 'stop' | 'contact'
  /** Envoi automatique : le lien « Ma situation a changé » est en bas de l'e-mail. */
  automatic?: true
}
const keep: SendRule = { pause: 'keep' }
/** Une réponse à son propre geste, ou un fait qu'elle doit connaître : ce qu'elle a gardé change, ou son argent bouge. */
const fact: SendRule = { pause: 'keep', automatic: true }
const stop: SendRule = { pause: 'stop', automatic: true }

/**
 * Tous les envois, un par ligne. Un nouveau type sans ligne ici ne compile pas. tests/unit/may-send.spec.ts compare
 * cette liste au tableau de docs/securite.md, et tests/db/pause.spec.ts essaie chaque ligne pendant une pause.
 */
export const SENDS: Record<SendType, SendRule> = {
  'login': keep, 'signup': keep, 'identity': keep, 'email-change': keep, 'security-notice': keep,
  // Vers une doula ou un administrateur seulement
  'invitation': keep, 'access-ended': keep, 'call-limit': keep, 'hour-freed': keep,
  'call:BOOKED': fact, 'call:MOVED': fact, 'call:CANCELLED': fact, 'call:EXISTING': fact, 'call:REASSIGNED': fact, 'call:HANDED_OVER': keep,
  'call:DAY_BEFORE': stop, 'call:HOUR_BEFORE': stop, 'call:SOON': stop, 'call:MISSED': stop, 'call:FOLLOW_UP': stop,
  'account:DOULA_CHANGED': stop, 'account:MESSAGE_WAITING': { pause: 'contact', automatic: true },
  'account:WORK_GIVEN': keep, 'account:WORK_TAKEN': keep, 'account:SALE_ATTENTION': keep, 'account:SALE_DISPUTED': keep, 'account:HELP_ASKED': keep, 'account:CLIENT_PAUSED': keep,
  'account:REVIEW_ASKED': keep, 'account:REVIEW_DONE': keep, 'account:REVIEW_OLD': keep, 'account:REVIEWER_ADDED': keep, 'account:MAIL_LIMIT': keep,
  'sale:PROPOSAL': stop, 'sale:WELCOME': fact, 'sale:RECEIPT': fact, 'sale:REFUNDED': fact, 'sale:PROBLEM': fact,
  'sale:INSTALLMENT_SOON': stop, 'sale:INSTALLMENT_FAILED': stop, 'sale:INSTALLMENT_CONFIRM': stop, 'sale:REMINDER_ONE': stop, 'sale:REMINDER_TWO': stop, 'sale:SUSPENDED': stop,
  'appointment:BOOKED': fact, 'appointment:MOVED': fact, 'appointment:CANCELLED': fact, 'appointment:DAY_BEFORE': stop, 'appointment:HOUR_BEFORE': stop, 'appointment:SOON': stop, 'appointment:MISSED': stop, 'appointment:HANDED_OVER': keep,
  'session:BOOKED': stop, 'session:MOVED': stop, 'session:CANCELLED': stop, 'session:DAY_BEFORE': stop, 'session:HOUR_BEFORE': stop, 'session:SOON': stop,
  'weekly': stop, 'visit-reminder': stop,
}
export const isStopped = (type: SendType) => SENDS[type].pause === 'stop'

/** Preuve que maySend() vient de dire oui. Elle sert une fois, pour cette adresse, et ne se fabrique pas ailleurs. */
export interface Permit { readonly type: SendType, readonly to: string, readonly footer: boolean }
const permits = new WeakMap<Permit, number>()
const LIFE = 60_000

function usePermit(permit: Permit | undefined, to: string): void {
  const until = permit && permits.get(permit)
  if (!until || until < Date.now() || permit.to !== to) throw new Error('Envoi sans autorisation')
  permits.delete(permit)
}
export const spendMailPermit = ({ permit, to }: SealedMail) => usePermit(permit, to)
export const spendPushPermit = (permit: Permit, userId: string) => usePermit(permit, userId)

export interface Recipient {
  /** Le compte, s'il est connu. Sinon, l'adresse le retrouve. */
  userId?: string | null
  email: string
  /** Vers le navigateur : l'autorisation vaut pour ce compte, pas pour une adresse e-mail. */
  push?: true
  /** Message de la semaine : l'envoi déjà réservé en base. */
  deliveryId?: string
  showDrafts?: boolean
}

/**
 * Seule décision d'envoi, appelée juste avant l'envoi. Elle relit la base : une pause mise une seconde plus tôt compte.
 * Null : rien ne part.
 */
export async function maySend(db: PrismaClient, type: SendType, { userId, email, push, deliveryId, showDrafts }: Recipient, now = new Date()): Promise<Permit | null> {
  const { pause, automatic } = SENDS[type]
  const person = pause === 'keep' && !automatic
    ? null
    : await db.user.findUnique({ where: userId ? { id: userId } : { email }, select: { id: true, role: true, journey: { select: { pausedAt: true, contactWanted: true } } } })
  const isMother = person?.role === 'MOTHER', isPaused = isMother && Boolean(person.journey?.pausedAt)
  if (isPaused && (pause === 'stop' || (pause === 'contact' && !person.journey!.contactWanted))) return null
  if (type === 'weekly') {
    if (!isMother || !deliveryId) return null
    const check = await checkWeekly(db, person.id, now, { deliveryId, showDrafts: Boolean(showDrafts) })
    if ('refusal' in check) return null
  }
  const permit: Permit = { type, to: push ? userId! : email, footer: Boolean(automatic) && isMother && !isPaused }
  permits.set(permit, Date.now() + LIFE)
  return permit
}

/** Attache l'autorisation à l'e-mail, et le lien « Ma situation a changé » quand il le faut. */
export const seal = (mail: Mail, permit: Permit, siteUrl: string, key?: string): SealedMail =>
  ({ ...permit.footer ? addFooter(mail, { text: mails.pause.footer, link: `${siteUrl}/espace/pause`, label: mails.pause.link }) : mail, permit, key })
