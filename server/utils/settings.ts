import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getApprovedRetention, getRetentionDays } from './call-retention'
import { getChanges, recordEvent } from './journal'

type Db = PrismaClient | Prisma.TransactionClient
const DEFAULTS = { minNoticeHours: 1, openDays: 90, callRetentionDays: null, retentionReviewedBy: null, retentionReviewedOn: null, contactEmail: null }

export async function readSettings(db: Db) {
  const { minNoticeHours, openDays, callRetentionDays, retentionReviewedBy, retentionReviewedOn, contactEmail } = await db.setting.findUnique({ where: { id: 1 } }) ?? DEFAULTS
  return { minNoticeHours, openDays, callRetentionDays, retentionReviewedBy, retentionReviewedOn: retentionReviewedOn?.toISOString().slice(0, 10) ?? null, contactEmail }
}
export type Settings = Awaited<ReturnType<typeof readSettings>>

/**
 * Durée appliquée par la suppression automatique. Null, donc rien n'est effacé, tant qu'un juriste n'a pas validé
 * la durée : dans les réglages, ou à défaut dans i18n/contenus/fr.json.
 */
export function getActiveRetention({ callRetentionDays, retentionReviewedBy, retentionReviewedOn }: Settings, now = new Date()): number | null {
  if (callRetentionDays === null) return getApprovedRetention(undefined, now)
  return retentionReviewedBy && retentionReviewedOn && Date.parse(retentionReviewedOn) <= now.getTime() ? getRetentionDays(callRetentionDays) : null
}

export type SettingsPatch = Partial<Settings>

/** Enregistre un groupe de réglages. Le journal note les nombres, jamais l'adresse ni le nom du juriste. */
export async function saveCompanySettings(db: PrismaClient, actorId: string, patch: SettingsPatch): Promise<void> {
  await db.$transaction(async (tx) => {
    const before = await readSettings(tx)
    const after = { ...before, ...patch }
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

export interface Site { contactEmail: string | null, retentionDays: number | null }
let cached: { site: Site, until: number } | undefined
const NOTHING: Site = { contactEmail: null, retentionDays: null }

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
    readSettings(db).then((settings): Site => ({ contactEmail: settings.contactEmail, retentionDays: getActiveRetention(settings) })).catch(() => last),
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
