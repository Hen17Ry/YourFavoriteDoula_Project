import type { Prisma, PrismaClient } from '../../prisma/generated/client'

/** Actions gardées dans le journal de l'administration. Leur texte est dans i18n/pages/equipe.fr.json, « admin.journal ». */
export const ADMIN_ACTIONS = [
  'doula_invited', 'invitation_cancelled', 'doula_joined', 'doula_ready', 'doula_link_changed', 'doula_disabled', 'two_factor_reset',
  'call_reassigned', 'call_cancelled', 'client_reassigned', 'cohort_created', 'cohort_updated', 'cohort_deleted', 'session_moved', 'session_cancelled', 'appointments_cancelled', 'help_closed',
  'mail_updated', 'mail_reset', 'offer_updated', 'settings_updated', 'retention_enabled', 'retention_disabled', 'message_retention_enabled', 'message_retention_disabled', 'backup_link_enabled', 'backup_link_disabled', 'recording_enabled', 'recording_disabled', 'admin_created', 'admin_disabled',
  'reviewer_invited', 'reviewer_joined', 'reviewer_disabled', 'content_approved', 'content_refused', 'content_published', 'content_unpublished', 'training_seen', 'training_unseen', 'testimonial_published', 'testimonial_removed',
] as const
export type AdminAction = typeof ADMIN_ACTIONS[number]

type Value = number | boolean | 'DRAFT' | 'OPEN' | 'CLOSED' | null
/** Le type n'accepte ni nom, ni e-mail, ni texte libre. */
export interface EventDetails {
  /** La doula qui reçoit l'appel ou le groupe. */
  doulaId?: string
  startsAt?: string
  calls?: number
  cancelled?: number
  cohorts?: number
  clients?: number
  messages?: number
  /** Un contenu du site ou un texte d'e-mail : son nom interne, « legal:charte », et le numéro de la version. */
  content?: string
  version?: number
  /** Ce qui a changé : ancienne et nouvelle valeur, pour un prix, un nombre ou un état. */
  changes?: Record<string, [Value, Value]>
  /** Un champ modifié dont la valeur n'est pas recopiée ici. */
  fields?: ('contact' | 'reply' | 'name' | 'link' | 'sessions' | 'retentionReview' | 'messageReview')[]
}

/** À appeler dans la transaction de l'action : l'une n'existe pas sans l'autre. `actorId` vide : commande sur le serveur. */
export async function recordEvent(tx: Prisma.TransactionClient, event: { actorId: string | null, action: AdminAction, targetId?: string, details?: EventDetails }): Promise<void> {
  await tx.adminEvent.create({ data: { ...event, details: (event.details ?? {}) as Prisma.InputJsonObject } })
}

/** Ce qui a vraiment changé entre deux états, ou null si rien. */
export function getChanges<T extends Record<string, Value>>(before: T, after: T): Record<string, [Value, Value]> | null {
  const changes = Object.keys(after).filter(key => before[key] !== after[key]).map((key): [string, [Value, Value]] => [key, [before[key]!, after[key]!]])
  return changes.length ? Object.fromEntries(changes) : null
}

const PAGE = 50

/** Du plus récent au plus ancien. Les noms sont relus maintenant : le journal, lui, ne garde que des identifiants. */
export async function listEvents(db: PrismaClient, before?: string) {
  const rows = await db.adminEvent.findMany({ where: before ? { id: { lt: before } } : {}, orderBy: { id: 'desc' }, take: PAGE + 1 })
  const events = rows.slice(0, PAGE).map(row => ({ ...row, action: row.action as AdminAction, details: row.details as EventDetails }))
  const ids = [...new Set(events.flatMap(({ actorId, targetId, details }) => [actorId, targetId, details.doulaId]).filter(id => id != null))]
  // Jamais une mère : ce journal parle de l'équipe, des groupes et des offres
  const people = await db.user.findMany({ where: { id: { in: ids }, role: { not: 'MOTHER' } }, select: { id: true, firstName: true } })
  const cohorts = await db.cohort.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
  const offers = await db.offerTranslation.findMany({ where: { offerId: { in: ids }, locale: 'FR' }, select: { offerId: true, name: true } })
  const names = new Map([...people.map(p => [p.id, p.firstName] as const), ...cohorts.map(c => [c.id, c.name] as const), ...offers.map(o => [o.offerId, o.name] as const)])
  const nameOf = (id?: string | null) => id ? names.get(id) ?? null : null
  return {
    events: events.map(({ id, at, action, actorId, targetId, details: { doulaId, ...details } }) => ({
      id, at, action, byServer: actorId === null, actor: nameOf(actorId), target: nameOf(targetId), doula: nameOf(doulaId), details,
    })),
    next: rows.length > PAGE ? events.at(-1)!.id : null,
  }
}
