import { isSafeHref } from '../../shared/utils/blocks'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { MODULE_SLUGS } from '../../shared/utils/program'
import { isPaused } from './pause'
import type { Format, LockReason, ModuleSlug, ProgramState, RoomState } from '../../shared/utils/program'
import type { Role } from '../../shared/utils/paths'
import { getModuleOpening, getSessionOf, listLeads, SESSION_DATES } from './module-openings'
import { cleanCaptions, cleanText, hasDraftText, parseModuleText } from './module-text'

/**
 * Le seul endroit qui décide si un module s'ouvre. Chaque page, chaque adresse de média et chaque morceau de fichier passe
 * par openModule() : une suspension, un remboursement ou une expiration se voit donc à la demande suivante.
 */
export interface Reader { userId: string, role: Role }
interface Options {
  /** Sur cette machine seulement : montrer les textes provisoires, marqués « À VALIDER ». */
  showDrafts: boolean
}

const ENROLLMENT = {
  status: true, startsAt: true, endsAt: true, offer: { select: { type: true } },
  cohort: { select: { startsAt: true, sessions: { select: SESSION_DATES } } },
} satisfies Prisma.EnrollmentSelect

interface Access {
  status: 'open' | 'suspended' | 'ended' | 'none' | 'paused'
  zone: string
  /** Tout est ouvert dès l'achat, dans un ordre conseillé. */
  isSolo: boolean
  endsAt: Date | null
  /** Null : aucune date connue. */
  getOpening: (position: number) => Date | null
}

async function readAccess(db: PrismaClient, { userId, role }: Reader, now: Date): Promise<Access> {
  const { timezone: zone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
  const closed = (status: 'suspended' | 'ended' | 'none' | 'paused', endsAt: Date | null = null): Access => ({ status, zone, isSolo: false, endsAt, getOpening: () => null })
  // L'équipe lit tout, pour connaître et présenter les modules
  if (role !== 'MOTHER') return { status: 'open', zone, isSolo: true, endsAt: null, getOpening: () => new Date(0) }

  // Les pages le disent déjà. Une route demandée sans elles répond pareil
  if (await isPaused(db, userId)) return closed('paused')
  const enrollments = await db.enrollment.findMany({
    where: { userId, offer: { includesProgram: true }, OR: [{ orderId: null }, { order: { status: { not: 'CANCELLED' } } }] },
    orderBy: { endsAt: 'desc' }, select: ENROLLMENT,
  })
  const current = enrollments.filter(({ status, endsAt }) => status === 'ACTIVE' && endsAt > now)
  if (!current.length) {
    const paused = enrollments.find(({ status, endsAt }) => status === 'SUSPENDED' && endsAt > now)
    if (paused) return closed('suspended', paused.endsAt)
    return enrollments.length ? closed('ended', enrollments[0]!.endsAt) : closed('none')
  }
  const leads = await listLeads(db)
  return {
    status: 'open', zone, endsAt: current[0]!.endsAt,
    isSolo: current.some(({ offer }) => offer.type === 'INDIVIDUAL'),
    // Deux accès en même temps : le plus tôt des deux
    getOpening: position => current.map(({ offer, startsAt, cohort }) => {
      if (offer.type === 'INDIVIDUAL') return startsAt
      if (!cohort) return null
      const session = getSessionOf(cohort, position)
      const opening = getModuleOpening(session.startsAt, zone, leads, now, session.dates)
      return opening > startsAt ? opening : startsAt
    }).reduce<Date | null>((first, date) => date && (!first || date < first) ? date : first, null),
  }
}

const TRANSLATION = { where: { locale: 'FR' } } as const
const MODULE = { id: true, slug: true, position: true, translations: TRANSLATION } satisfies Prisma.ModuleSelect
type ModuleRow = Prisma.ModuleGetPayload<{ select: typeof MODULE }>
type Content = ModuleRow['translations'][number]

/** Publié et relu, ou provisoire. Les six modules touchent à la santé : aucun ne sort sans le nom de son relecteur. */
export function getContentState({ translations: [content] }: Pick<ModuleRow, 'translations'>, now = new Date()): 'ready' | 'draft' {
  if (!content?.publishedAt || content.publishedAt > now) return 'draft'
  if (!content.reviewerName?.trim() || !content.reviewedAt || content.reviewedAt > now) return 'draft'
  return hasDraftText(content.title, content.summary, content.body, content.transcript, content.captions, content.weeklyAction, content.reviewerName) ? 'draft' : 'ready'
}

function getRoom(access: Access, module: ModuleRow, { showDrafts }: Options, now: Date): { room: RoomState, opensAt: Date | null } {
  if (access.status !== 'open') return { room: 'closed', opensAt: null }
  if (!module.translations.length || (!showDrafts && getContentState(module, now) === 'draft')) return { room: 'preparing', opensAt: null }
  const opensAt = access.getOpening(module.position)
  if (!opensAt) return { room: 'preparing', opensAt: null }
  return opensAt <= now ? { room: 'open', opensAt: null } : { room: 'soon', opensAt }
}

const PROGRESS = {
  moduleId: true, videoPositionSeconds: true, audioPositionSeconds: true, textPart: true,
  videoPositionAt: true, audioPositionAt: true, textPartAt: true, completedAt: true,
} satisfies Prisma.ModuleProgressSelect
type ProgressRow = Prisma.ModuleProgressGetPayload<{ select: typeof PROGRESS }>

/** Dernier format utilisé, et quand. */
function getLastUse(row: ProgressRow | undefined): { kind: Format, at: Date } | null {
  if (!row) return null
  const uses = [{ kind: 'video' as const, at: row.videoPositionAt }, { kind: 'audio' as const, at: row.audioPositionAt }, { kind: 'text' as const, at: row.textPartAt }]
  return uses.filter((use): use is { kind: Format, at: Date } => use.at !== null).sort((a, b) => b.at.getTime() - a.at.getTime())[0] ?? null
}

const WEEK = 7 * 24 * 60 * 60_000

/** L'accueil du programme : où elle en est, et une seule chose à faire. Aucun retard, aucun pourcentage. */
export async function readProgram(db: PrismaClient, reader: Reader, options: Options, now = new Date()) {
  const access = await readAccess(db, reader, now)
  const rows = await db.module.findMany({ where: { slug: { in: MODULE_SLUGS } }, orderBy: { position: 'asc' }, select: MODULE })
  // Toujours le compte qui demande. Pour l'équipe, il n'y a rien à lire.
  const progress = new Map(reader.role === 'MOTHER' ? (await db.moduleProgress.findMany({ where: { userId: reader.userId }, select: PROGRESS })).map(row => [row.moduleId, row]) : [])
  const modules = rows.map((row) => {
    const { room, opensAt } = getRoom(access, row, options, now), [content] = row.translations
    const own = progress.get(row.id), last = getLastUse(own)
    return {
      slug: row.slug as ModuleSlug, position: row.position, title: content?.title ?? '',
      // Rien du contenu avant l'ouverture : un titre et une date suffisent
      summary: content && room === 'open' ? cleanText(content.summary) : null,
      room, opensAt, isDraft: room === 'open' && getContentState(row, now) === 'draft',
      isStarted: last !== null, isDone: Boolean(own?.completedAt), usedAt: last?.at ?? null,
    }
  })
  const open = modules.filter(({ room }) => room === 'open'), left = open.filter(({ isDone }) => !isDone)
  // Celui qu'elle suit en ce moment ; sinon le plus récent du groupe, ou le premier dans l'ordre conseillé
  const recent = left.filter(({ usedAt }) => usedAt && now.getTime() - usedAt.getTime() < WEEK).sort((a, b) => b.usedAt!.getTime() - a.usedAt!.getTime())[0]
  const today = recent ?? (access.isSolo ? left[0] : left.at(-1)) ?? null
  const next = modules.filter(({ room }) => room === 'soon').sort((a, b) => a.opensAt!.getTime() - b.opensAt!.getTime())[0] ?? null
  const state: ProgramState = access.status !== 'open'
    ? access.status
    : today ? 'active' : !open.length ? 'waiting' : modules.every(({ isDone }) => isDone) ? 'done' : 'rest'
  return {
    state, zone: access.zone, isSolo: access.isSolo, endsAt: access.endsAt,
    today: today && { slug: today.slug, title: today.title, summary: today.summary, isStarted: today.isStarted },
    next: next && { title: next.title, opensAt: next.opensAt! },
    modules: modules.map(({ usedAt: _, ...module }) => module),
  }
}
export type Program = Awaited<ReturnType<typeof readProgram>>

export type OpenedModule
  = | { status: 'open', id: string, slug: ModuleSlug, position: number, content: Content, isDraft: boolean, zone: string }
    | { status: 'locked', reason: LockReason, position: number, title: string, opensAt: Date | null, zone: string }

/** Vérifie tout, à chaque demande : achat, offre, dates, suspension, relecture. Null : ce module n'existe pas. */
export async function openModule(db: PrismaClient, reader: Reader, slug: string, options: Options, now = new Date()): Promise<OpenedModule | null> {
  const row = MODULE_SLUGS.includes(slug as ModuleSlug) ? await db.module.findUnique({ where: { slug }, select: MODULE }) : null
  if (!row) return null
  const access = await readAccess(db, reader, now)
  const { room, opensAt } = getRoom(access, row, options, now), [content] = row.translations
  if (room === 'open') return { status: 'open', id: row.id, slug: row.slug as ModuleSlug, position: row.position, content: content!, isDraft: getContentState(row, now) === 'draft', zone: access.zone }
  const reason = room === 'closed' ? access.status as 'suspended' | 'ended' | 'none' | 'paused' : room
  return { status: 'locked', reason, position: row.position, title: content?.title ?? '', opensAt, zone: access.zone }
}

/** Référence écrite sur les vidéos et en bas de page. Elle ne dit rien à personne, sauf à nous. */
export const getReference = (userId: string) => userId.replaceAll('-', '').slice(-8).toUpperCase().replace(/(.{4})/, '$1\u00A0')

/** Le contenu d'un module ouvert, déjà découpé en texte simple. Aucune adresse de média : elles se demandent à part. */
/** Écrites par la publication. Relues ici : une adresse qui n'est pas en https ne sort pas. */
const listSources = (value: unknown) => (Array.isArray(value) ? value as { name?: unknown, url?: unknown }[] : []).flatMap(({ name, url }) => typeof name === 'string' && typeof url === 'string' && url.startsWith('https://') && isSafeHref(url) ? [{ name, url }] : [])

export async function readModule(db: PrismaClient, reader: Reader, opened: Extract<OpenedModule, { status: 'open' }>, hasMedia: boolean) {
  const { content, slug, position, isDraft, zone } = opened
  const own = reader.role === 'MOTHER' ? await db.moduleProgress.findUnique({ where: { userId_moduleId: { userId: reader.userId, moduleId: opened.id } }, select: PROGRESS }) : null
  const parts = parseModuleText(content.body)
  return {
    slug, position, isDraft, zone, title: content.title, summary: cleanText(content.summary),
    parts, transcript: parseModuleText(content.transcript), action: cleanText(content.weeklyAction).trim() || null,
    video: hasMedia && content.videoAssetId ? { seconds: content.videoSeconds, hasCaptions: cleanCaptions(content.captions) !== null } : null,
    audio: hasMedia && content.audioAssetId ? { seconds: content.audioSeconds } : null,
    hasSheet: hasMedia && content.sheetAssetId !== null,
    sources: listSources(content.sources),
    review: !isDraft && content.reviewerName && content.reviewedAt ? { by: content.reviewerName, on: content.reviewedAt } : null,
    reference: getReference(reader.userId),
    progress: {
      video: own?.videoPositionSeconds ?? 0, audio: own?.audioPositionSeconds ?? 0, text: Math.min(own?.textPart ?? 0, Math.max(0, parts.length - 1)),
      last: getLastUse(own ?? undefined)?.kind ?? null, isDone: Boolean(own?.completedAt),
    },
  }
}

const COLUMNS = { video: ['videoPositionSeconds', 'videoPositionAt'], audio: ['audioPositionSeconds', 'audioPositionAt'], text: ['textPart', 'textPartAt'] } as const
/** Deux appareils au même moment : une seule ligne, sans erreur pour aucun des deux. */
const ensureRow = (db: PrismaClient, userId: string, moduleId: string) => db.moduleProgress.createMany({ data: { userId, moduleId }, skipDuplicates: true })
export interface Position { kind: Format, position: number, recordedAt: Date }

/** Garde une position. Deux appareils, ou un envoi retardé par une coupure : la plus récente l'emporte, jamais la dernière arrivée. */
export async function savePosition(db: PrismaClient, userId: string, moduleId: string, { kind, position, recordedAt }: Position): Promise<void> {
  const [value, at] = COLUMNS[kind]
  await ensureRow(db, userId, moduleId)
  await db.moduleProgress.updateMany({ where: { userId, moduleId, OR: [{ [at]: null }, { [at]: { lt: recordedAt } }] }, data: { [value]: position, [at]: recordedAt } })
}

/** « Terminé », ou rouvert. C'est elle qui décide : rien ne le fait à sa place. */
export async function markModule(db: PrismaClient, userId: string, moduleId: string, isDone: boolean, now = new Date()): Promise<void> {
  await ensureRow(db, userId, moduleId)
  await db.moduleProgress.updateMany({ where: { userId, moduleId }, data: { completedAt: isDone ? now : null } })
}
