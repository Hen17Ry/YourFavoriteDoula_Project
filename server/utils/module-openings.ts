import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { MODULE_SLUGS, LEAD_DAYS } from '../../shared/utils/program'
import { addDays, fromLocal, getLocalDay } from '../../shared/utils/zones'
import { getChanges, recordEvent } from './journal'

export interface LeadChange { since: Date, days: number }
/** La séance était à cette date jusqu'à `until`. */
export interface PastDate { startsAt: Date, until: Date }

/** Minuit, chez elle, `days` jours avant la séance. Le jour se compte au calendrier : un changement d'heure n'y change rien. */
export const getOpening = (session: Date, zone: string, days: number) => fromLocal(addDays(getLocalDay(session.getTime(), zone), -days), 0, zone)

/**
 * Quand ce module s'est ouvert, ou s'ouvrira. Chaque délai compte pour la période où il était en vigueur : si le module
 * s'est ouvert pendant l'une d'elles, il le reste, même quand l'administrateur raccourcit ensuite le délai. `dates` : les
 * anciennes dates de la séance. Une séance repoussée ne referme pas non plus son module.
 */
export function getModuleOpening(session: Date, zone: string, changes: LeadChange[], now: Date, dates: PastDate[] = []): Date {
  const leads = changes.filter(({ since }) => since <= now).sort((a, b) => a.since.getTime() - b.since.getTime())
  const past = dates.filter(({ until }) => until <= now).sort((a, b) => a.until.getTime() - b.until.getTime())
  // À chaque changement, du délai ou de la date, une nouvelle période commence
  const starts = [-Infinity, ...new Set([...leads.map(({ since }) => since.getTime()), ...past.map(({ until }) => until.getTime())].sort((a, b) => a - b))]
  const periods = starts.map(from => ({
    from,
    days: leads.findLast(({ since }) => since.getTime() <= from)?.days ?? LEAD_DAYS.fallback as number,
    date: past.find(({ until }) => until.getTime() > from)?.startsAt ?? session,
  }))
  for (const [index, { from, days, date }] of periods.entries()) {
    const opening = Math.max(getOpening(date, zone, days), from)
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

interface Sessions { startsAt: Date, sessions: { position: number, startsAt: Date, dates: PastDate[] }[] }
/** Ce qu'il faut lire d'un groupe pour connaître l'ouverture de ses modules. */
export const SESSION_DATES = { position: true, startsAt: true, dates: { select: { startsAt: true, until: true } } } as const
/**
 * La séance qui parle d'un module : celle du même numéro, même déplacée après une autre, même annulée. Moins de séances que de
 * modules : la dernière.
 */
export function getSessionOf({ startsAt, sessions }: Sessions, position: number): { startsAt: Date, dates: PastDate[] } {
  const last = [...sessions].sort((a, b) => b.position - a.position)[0]
  return sessions.find(session => session.position === position) ?? last ?? { startsAt, dates: [] }
}

/** Pour la doula : quels modules sont ouverts dans son groupe, à son heure. Rien sur les clientes. */
export async function listCohortOpenings(db: PrismaClient, cohort: Sessions, zone: string, now = new Date()) {
  const leads = await listLeads(db)
  const modules = await db.module.findMany({ where: { slug: { in: MODULE_SLUGS } }, orderBy: { position: 'asc' }, select: { slug: true, position: true, translations: { where: { locale: 'FR' }, select: { title: true } } } })
  return modules.map(({ slug, position, translations }) => {
    const session = getSessionOf(cohort, position)
    const opensAt = getModuleOpening(session.startsAt, zone, leads, now, session.dates)
    return { slug, title: translations[0]?.title ?? '', opensAt, isOpen: opensAt <= now }
  })
}
