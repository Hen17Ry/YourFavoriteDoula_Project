import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { CALL_MINUTES } from '../../shared/utils/calls'
import { countOldCalls, getRetentionDays } from './call-retention'
import { countOldMessages } from './message-retention'
import { getChanges, recordEvent } from './journal'

type Db = PrismaClient | Prisma.TransactionClient
const DEFAULTS = { minNoticeHours: 1, openDays: 90, callMinutes: CALL_MINUTES, firstReminderHours: 24, lastReminderMinutes: 120, pushReminderMinutes: 10, recordingDays: 30, backupLinkEnabledAt: null, recordingEnabledAt: null, callRetentionDays: null, retentionReviewedBy: null, retentionReviewedOn: null, retentionEnabledAt: null, contactEmail: null, replyEmail: null as string | null, replyHours: 24, absenceLimit: 2, messageRetentionDays: null, messageRetentionReviewedBy: null, messageRetentionReviewedOn: null, messageRetentionEnabledAt: null }
const toDay = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null
const fromDay = (day: string | null) => day ? new Date(`${day}T00:00:00Z`) : null

/** Durées proposées tant que personne n'en a choisi. Rien n'est effacé sans la relecture d'un juriste. */
export const PROPOSED_DAYS = { calls: 365, messages: null } as const

export async function readSettings(db: Db) {
  const row = await db.setting.findUnique({ where: { id: 1 } }) ?? DEFAULTS
  const { minNoticeHours, openDays, callMinutes, firstReminderHours, lastReminderMinutes, pushReminderMinutes, recordingDays, backupLinkEnabledAt, recordingEnabledAt, callRetentionDays, retentionReviewedBy, retentionEnabledAt, contactEmail, replyEmail, replyHours, absenceLimit, messageRetentionDays, messageRetentionReviewedBy, messageRetentionEnabledAt } = row
  return {
    minNoticeHours, openDays, callMinutes, firstReminderHours, lastReminderMinutes, pushReminderMinutes, recordingDays, backupLinkEnabledAt, recordingEnabledAt, callRetentionDays, retentionReviewedBy, retentionReviewedOn: toDay(row.retentionReviewedOn), retentionEnabledAt, contactEmail, replyEmail,
    replyHours, absenceLimit, messageRetentionDays, messageRetentionReviewedBy, messageRetentionReviewedOn: toDay(row.messageRetentionReviewedOn), messageRetentionEnabledAt,
  }
}
export type Settings = Awaited<ReturnType<typeof readSettings>>

/**
 * Durée appliquée par la suppression automatique. Null, donc rien n'est effacé, sans ces deux conditions : un juriste a
 * validé la durée, et un administrateur a ensuite confirmé l'activation. PROPOSED_DAYS n'est qu'une proposition.
 */
export function getActiveRetention(settings: Settings, now = new Date()): number | null {
  return settings.retentionEnabledAt ? getReviewedRetention(settings, now) : null
}
/** Durée validée par un juriste, activée ou non. */
export function getReviewedRetention({ callRetentionDays, retentionReviewedBy, retentionReviewedOn }: Settings, now = new Date()): number | null {
  return retentionReviewedBy && retentionReviewedOn && Date.parse(retentionReviewedOn) <= now.getTime() ? getRetentionDays(callRetentionDays) : null
}

/** Les mêmes conditions pour les messages, avec leur propre durée et leur propre activation. */
export function getActiveMessageRetention(settings: Settings, now = new Date()): number | null {
  return settings.messageRetentionEnabledAt ? getReviewedMessageRetention(settings, now) : null
}
export const getReviewedMessageRetention = ({ messageRetentionDays, messageRetentionReviewedBy, messageRetentionReviewedOn }: Settings, now = new Date()) =>
  messageRetentionReviewedBy && messageRetentionReviewedOn && Date.parse(messageRetentionReviewedOn) <= now.getTime() ? getRetentionDays(messageRetentionDays) : null

export type SettingsPatch = Partial<Omit<Settings, 'retentionEnabledAt' | 'messageRetentionEnabledAt' | 'backupLinkEnabledAt' | 'recordingEnabledAt'>>

/** Enregistre un groupe de réglages. Le journal note les nombres, jamais l'adresse ni le nom du juriste. */
export async function saveCompanySettings(db: PrismaClient, actorId: string, patch: SettingsPatch): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await readSettings(tx)
    // Une durée ou une relecture modifiée arrête l'effacement : il faut le confirmer à nouveau
    const isRetention = 'callRetentionDays' in patch || 'retentionReviewedBy' in patch || 'retentionReviewedOn' in patch
    const isMessages = 'messageRetentionDays' in patch || 'messageRetentionReviewedBy' in patch || 'messageRetentionReviewedOn' in patch
    const after = { ...before, ...patch, ...(isRetention ? { retentionEnabledAt: null } : {}), ...(isMessages ? { messageRetentionEnabledAt: null } : {}) }
    const data = { ...after, retentionReviewedOn: fromDay(after.retentionReviewedOn), messageRetentionReviewedOn: fromDay(after.messageRetentionReviewedOn) }
    await tx.setting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
    const numbers = ({ minNoticeHours, openDays, callMinutes, firstReminderHours, lastReminderMinutes, pushReminderMinutes, recordingDays, callRetentionDays, replyHours, absenceLimit, messageRetentionDays }: Settings) => ({ minNoticeHours, openDays, callMinutes, firstReminderHours, lastReminderMinutes, pushReminderMinutes, recordingDays, callRetentionDays, replyHours, absenceLimit, messageRetentionDays })
    const changes = getChanges(numbers(before), numbers(after))
    const fields = [
      ...before.contactEmail !== after.contactEmail ? ['contact' as const] : [],
      ...before.replyEmail !== after.replyEmail ? ['reply' as const] : [],
      ...before.retentionReviewedBy !== after.retentionReviewedBy || before.retentionReviewedOn !== after.retentionReviewedOn ? ['retentionReview' as const] : [],
      ...before.messageRetentionReviewedBy !== after.messageRetentionReviewedBy || before.messageRetentionReviewedOn !== after.messageRetentionReviewedOn ? ['messageReview' as const] : [],
    ]
    if (changes || fields.length) await recordEvent(tx, { actorId, action: 'settings_updated', details: { ...(changes ? { changes } : {}), ...(fields.length ? { fields } : {}) } })
  })
}

/** Un choix allumé ou éteint, avec sa date. Le journal garde qui l'a fait. */
const OPTIONS = { backupLink: ['backupLinkEnabledAt', 'backup_link_enabled', 'backup_link_disabled'], recording: ['recordingEnabledAt', 'recording_enabled', 'recording_disabled'] } as const
export type Option = keyof typeof OPTIONS
export async function switchOption(db: PrismaClient, actorId: string, option: Option, isOn: boolean, now = new Date()): Promise<void> {
  const [field, on, off] = OPTIONS[option]
  await db.$transaction(async (tx) => {
    const before = await readSettings(tx)
    if (Boolean(before[field]) === isOn) return
    await tx.setting.upsert({ where: { id: 1 }, create: { id: 1, [field]: isOn ? now : null }, update: { [field]: isOn ? now : null } })
    await recordEvent(tx, { actorId, action: isOn ? on : off })
  })
}

/** Les deux suppressions automatiques : les anciens appels, et les messages d'un accompagnement terminé. */
const PURGES = {
  calls: { getDays: getReviewedRetention, count: countOldCalls, field: 'retentionEnabledAt', on: 'retention_enabled', off: 'retention_disabled' },
  messages: { getDays: getReviewedMessageRetention, count: countOldMessages, field: 'messageRetentionEnabledAt', on: 'message_retention_enabled', off: 'message_retention_disabled' },
} as const
export type Purge = keyof typeof PURGES

/**
 * Active une suppression automatique, ou l'arrête (`expected` null). `expected` : le nombre affiché au moment de confirmer.
 * S'il a changé, rien n'est activé.
 */
export function switchRetention(db: PrismaClient, actorId: string, expected: number | null, now = new Date(), what: Purge = 'calls'): Promise<'done' | 'changed' | 'invalid'> {
  const { getDays, count, field, on, off } = PURGES[what]
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM settings WHERE id = 1 FOR UPDATE`
    const days = getDays(await readSettings(tx), now)
    if (expected !== null) {
      if (!days) return 'invalid'
      if (await count(tx, days, now) !== expected) return 'changed'
    }
    await tx.setting.updateMany({ where: { id: 1 }, data: { [field]: expected === null ? null : now } })
    await recordEvent(tx, { actorId, action: expected === null ? off : on, details: expected === null ? {} : { [what]: expected } })
    return 'done'
  })
}

let reply: { email: string | null, until: number } = { email: null, until: 0 }
/** Où répondent les personnes : l'adresse choisie, sinon celle de contact. Relue toutes les dix secondes ; base en panne : la dernière connue. */
export async function readReplyEmail(db: PrismaClient, now = Date.now()): Promise<string | null> {
  if (reply.until > now) return reply.email
  reply = { ...reply, until: now + 10_000 }
  const row = await db.setting.findUnique({ where: { id: 1 }, select: { replyEmail: true, contactEmail: true } }).catch(() => undefined)
  if (row !== undefined) reply.email = row?.replyEmail ?? row?.contactEmail ?? null
  return reply.email
}

/** Prix d'une offre ouverte, en centimes. */
export interface SitePrice { amount: number, currency: string }
export interface Site { callMinutes: number, contactEmail: string | null, retentionDays: number | null, prices: { group: SitePrice | null, solo: SitePrice | null } }
let cached: { site: Site, until: number } | undefined
const NOTHING: Site = { callMinutes: CALL_MINUTES, contactEmail: null, retentionDays: null, prices: { group: null, solo: null } }

/** Les prix affichés sont ceux qui seront payés : la même ligne de la base. */
export async function readPrices(db: Db): Promise<Site['prices']> {
  const offers = await db.offer.findMany({ where: { isActive: true, priceCents: { gt: 0 } }, orderBy: { createdAt: 'asc' }, select: { type: true, priceCents: true, currency: true } })
  const find = (type: 'GROUP' | 'INDIVIDUAL') => {
    const offer = offers.find(item => item.type === type)
    return offer ? { amount: offer.priceCents, currency: offer.currency } : null
  }
  return { group: find('GROUP'), solo: find('INDIVIDUAL') }
}

/**
 * Pour les pages publiques. Relu au plus toutes les dix secondes. Base en panne ou lente : la dernière valeur connue,
 * et la page s'affiche quand même. La page des signes d'alerte ne dépend jamais de la base.
 */
export async function readSite(db: PrismaClient, now = Date.now()): Promise<Site> {
  if (cached && cached.until > now) return cached.site
  const last = cached?.site ?? NOTHING
  // Posé avant la lecture : une base en panne n'est pas redemandée par chaque visite
  cached = { site: last, until: now + 10_000 }
  let timer: ReturnType<typeof setTimeout> | undefined
  const site = await Promise.race([
    Promise.all([readSettings(db), readPrices(db)]).then(([settings, prices]): Site => ({ callMinutes: settings.callMinutes, contactEmail: settings.contactEmail, retentionDays: getActiveRetention(settings), prices })).catch(() => last),
    new Promise<Site>((resolve) => {
      timer = setTimeout(() => resolve(last), 1000)
    }),
  ])
  clearTimeout(timer)
  cached = { site, until: now + 10_000 }
  return site
}
/** Après un enregistrement : ce serveur montre tout de suite la nouvelle valeur. */
export const forgetSite = () => {
  cached = undefined
  reply.until = 0
}
