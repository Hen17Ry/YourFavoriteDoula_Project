import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { countOldCalls, getRetentionDays } from './call-retention'
import { getChanges, recordEvent } from './journal'

type Db = PrismaClient | Prisma.TransactionClient
const DEFAULTS = { minNoticeHours: 1, openDays: 90, callRetentionDays: null, retentionReviewedBy: null, retentionReviewedOn: null, retentionEnabledAt: null, contactEmail: null }

export async function readSettings(db: Db) {
  const { minNoticeHours, openDays, callRetentionDays, retentionReviewedBy, retentionReviewedOn, retentionEnabledAt, contactEmail } = await db.setting.findUnique({ where: { id: 1 } }) ?? DEFAULTS
  return { minNoticeHours, openDays, callRetentionDays, retentionReviewedBy, retentionReviewedOn: retentionReviewedOn?.toISOString().slice(0, 10) ?? null, retentionEnabledAt, contactEmail }
}
export type Settings = Awaited<ReturnType<typeof readSettings>>

/**
 * Durée appliquée par la suppression automatique. Null, donc rien n'est effacé, sans ces deux conditions : un juriste a
 * validé la durée, et un administrateur a ensuite confirmé l'activation. La durée de i18n/contenus/fr.json n'est qu'une proposition.
 */
export function getActiveRetention(settings: Settings, now = new Date()): number | null {
  return settings.retentionEnabledAt ? getReviewedRetention(settings, now) : null
}
/** Durée validée par un juriste, activée ou non. */
export function getReviewedRetention({ callRetentionDays, retentionReviewedBy, retentionReviewedOn }: Settings, now = new Date()): number | null {
  return retentionReviewedBy && retentionReviewedOn && Date.parse(retentionReviewedOn) <= now.getTime() ? getRetentionDays(callRetentionDays) : null
}

export type SettingsPatch = Partial<Omit<Settings, 'retentionEnabledAt'>>

/** Enregistre un groupe de réglages. Le journal note les nombres, jamais l'adresse ni le nom du juriste. */
export async function saveCompanySettings(db: PrismaClient, actorId: string, patch: SettingsPatch): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await readSettings(tx)
    // Une durée ou une relecture modifiée arrête l'effacement : il faut le confirmer à nouveau
    const isRetention = 'callRetentionDays' in patch || 'retentionReviewedBy' in patch || 'retentionReviewedOn' in patch
    const after = { ...before, ...patch, ...(isRetention ? { retentionEnabledAt: null } : {}) }
    const { retentionReviewedOn, ...rest } = after
    const data = { ...rest, retentionReviewedOn: retentionReviewedOn ? new Date(`${retentionReviewedOn}T00:00:00Z`) : null }
    await tx.setting.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data })
    const numbers = ({ minNoticeHours, openDays, callRetentionDays }: Settings) => ({ minNoticeHours, openDays, callRetentionDays })
    const changes = getChanges(numbers(before), numbers(after))
    const fields = [
      ...before.contactEmail !== after.contactEmail ? ['contact' as const] : [],
      ...before.retentionReviewedBy !== after.retentionReviewedBy || before.retentionReviewedOn !== after.retentionReviewedOn ? ['retentionReview' as const] : [],
    ]
    if (changes || fields.length) await recordEvent(tx, { actorId, action: 'settings_updated', details: { ...(changes ? { changes } : {}), ...(fields.length ? { fields } : {}) } })
  })
}

/**
 * Active la suppression automatique, ou l'arrête (`expected` null). `expected` : le nombre d'appels affiché au moment de
 * confirmer. S'il a changé, rien n'est activé.
 */
export function switchRetention(db: PrismaClient, actorId: string, expected: number | null, now = new Date()): Promise<'done' | 'changed' | 'invalid'> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM settings WHERE id = 1 FOR UPDATE`
    const days = getReviewedRetention(await readSettings(tx), now)
    if (expected !== null) {
      if (!days) return 'invalid'
      if (await countOldCalls(tx, days, now) !== expected) return 'changed'
    }
    await tx.setting.updateMany({ where: { id: 1 }, data: { retentionEnabledAt: expected === null ? null : now } })
    await recordEvent(tx, { actorId, action: expected === null ? 'retention_disabled' : 'retention_enabled', details: expected === null ? {} : { calls: expected } })
    return 'done'
  })
}

/** Prix d'une offre ouverte, en centimes. */
export interface SitePrice { amount: number, currency: string }
export interface Site { contactEmail: string | null, retentionDays: number | null, prices: { group: SitePrice | null, solo: SitePrice | null } }
let cached: { site: Site, until: number } | undefined
const NOTHING: Site = { contactEmail: null, retentionDays: null, prices: { group: null, solo: null } }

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
    Promise.all([readSettings(db), readPrices(db)]).then(([settings, prices]): Site => ({ contactEmail: settings.contactEmail, retentionDays: getActiveRetention(settings), prices })).catch(() => last),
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
}
