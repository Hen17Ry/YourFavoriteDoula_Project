import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { MODULE_SLUGS, LEAD_DAYS } from '../../shared/utils/program'
import { addDays, fromLocal, getLocalDay } from '../../shared/utils/zones'
import { getChanges, recordEvent } from './journal'

export interface LeadChange { since: Date, days: number }

/** Minuit, chez elle, `days` jours avant la séance. Le jour se compte au calendrier : un changement d'heure n'y change rien. */
export const getOpening = (session: Date, zone: string, days: number) => fromLocal(addDays(getLocalDay(session.getTime(), zone), -days), 0, zone)

/**
 * Quand ce module s'est ouvert, ou s'ouvrira. Chaque délai compte pour la période où il était en vigueur : si le module
 * s'est ouvert pendant l'une d'elles, il le reste, même quand l'administrateur raccourcit ensuite le délai.
 */
export function getModuleOpening(session: Date, zone: string, changes: LeadChange[], now: Date): Date {
  const periods = [
    { from: -Infinity, days: LEAD_DAYS.fallback as number },
    ...changes.filter(({ since }) => since <= now).sort((a, b) => a.since.getTime() - b.since.getTime()).map(({ since, days }) => ({ from: since.getTime(), days })),
  ]
  for (const [index, { from, days }] of periods.entries()) {
    const opening = Math.max(getOpening(session, zone, days), from)
    if (opening <= now.getTime() && opening < (periods[index + 1]?.from ?? Infinity)) return new Date(opening)
  }
  return new Date(getOpening(session, zone, periods.at(-1)!.days))
}

type Db = PrismaClient | Prisma.TransactionClient
export const listLeads = (db: Db): Promise<LeadChange[]> => db.moduleLead.findMany({ orderBy: { since: 'asc' } })
export const readLeadDays = async (db: Db): Promise<number> => (await db.moduleLead.findFirst({ orderBy: { since: 'desc' } }))?.days ?? LEAD_DAYS.fallback

/** Change le délai pour la suite. L'ancien reste dans la table : les modules déjà ouverts ne se referment pas. */
export function saveLeadDays(db: PrismaClient, actorId: string, days: number, now = new Date()): Promise<void> {
  return db.$transaction(async (tx) => {
    // Deux administrateurs au même moment : l'un après l'autre
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('module_leads'))::text`
    const changes = getChanges({ moduleLeadDays: await readLeadDays(tx) }, { moduleLeadDays: days })
    if (!changes) return
    await tx.moduleLead.upsert({ where: { since: now }, create: { since: now, days }, update: { days } })
    await recordEvent(tx, { actorId, action: 'settings_updated', details: { changes } })
  })
}

interface Sessions { startsAt: Date, sessions: { startsAt: Date }[] }
/** La séance qui parle d'un module : la première pour le module 1. Moins de séances que de modules : la dernière. */
export const getSessionOf = ({ startsAt, sessions }: Sessions, position: number) => (sessions[position - 1] ?? sessions.at(-1))?.startsAt ?? startsAt

/** Pour la doula : quels modules sont ouverts dans son groupe, à son heure. Rien sur les clientes. */
export async function listCohortOpenings(db: PrismaClient, cohort: Sessions, zone: string, now = new Date()) {
  const leads = await listLeads(db)
  const modules = await db.module.findMany({ where: { slug: { in: MODULE_SLUGS } }, orderBy: { position: 'asc' }, select: { slug: true, position: true, translations: { where: { locale: 'FR' }, select: { title: true } } } })
  return modules.map(({ slug, position, translations }) => {
    const opensAt = getModuleOpening(getSessionOf(cohort, position), zone, leads, now)
    return { slug, title: translations[0]?.title ?? '', opensAt, isOpen: opensAt <= now }
  })
}
