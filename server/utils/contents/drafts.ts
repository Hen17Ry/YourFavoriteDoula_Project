import type { ContentKind, Prisma, PrismaClient, UserRole } from '../../../prisma/generated/client'
import type { Body } from '../../../shared/utils/content-fields'
import { planAccountNotices } from '../account-notices'
import { eraseFiles } from '../files/erase'
import { getContentName, getTitle, hashTraining } from './names'
import { findDrafts, findProblems, getBodySchema, hashBody } from './clean'

type Tx = Prisma.TransactionClient
export interface Writer { userId: string, role: UserRole }
/** Un autre auteur, ou dix minutes plus tard : l'ancien texte est gardé avant d'être remplacé. */
const CHECKPOINT = 10 * 60_000
export const PATIENT = { maxWait: 10_000, timeout: 15_000 }

/** L'administrateur écrit tout, sauf le profil d'une doula. Une doula n'écrit que le sien. Un relecteur n'écrit rien. */
export const canWrite = ({ userId, role }: Writer, { kind, ownerId }: { kind: ContentKind, ownerId: string | null }) =>
  kind === 'FIXED' ? false : kind === 'PROFILE' ? role === 'DOULA' && ownerId === userId : role === 'ADMIN'
/** Lire : ce qu'on peut écrire, et pour l'administrateur tout le reste. */
export const canRead = (actor: Writer, content: { kind: ContentKind, ownerId: string | null }) => actor.role === 'ADMIN' || canWrite(actor, content)

export async function lockContent(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1 FROM contents WHERE id = ${id}::uuid FOR UPDATE`
  return tx.content.findUnique({ where: { id }, include: { submitted: true, published: true } })
}
type Locked = NonNullable<Awaited<ReturnType<typeof lockContent>>>

/** Garde un texte tel qu'il est. Le même texte que la dernière version n'en crée pas une autre. */
export async function keepVersion(tx: Tx, content: { id: string, authorIds: string[], savedBy: string | null }, body: Body): Promise<{ id: string, hash: string }> {
  const last = await tx.contentVersion.findFirst({ where: { contentId: content.id }, orderBy: { number: 'desc' }, select: { id: true, number: true, hash: true, authorIds: true } })
  const hash = hashBody(body)
  // Un auteur de plus : la version doit le connaître, pour qu'il ne puisse pas l'approuver
  if (last && last.hash === hash && content.authorIds.every(author => last.authorIds.includes(author))) return last
  return tx.contentVersion.create({ data: { contentId: content.id, number: (last?.number ?? 0) + 1, body: body as Prisma.InputJsonObject, hash, authorIds: content.authorIds, savedBy: content.savedBy }, select: { id: true, hash: true } })
}

/** Écrit le brouillon. Le texte exact de la version en ligne n'a pas besoin d'une nouvelle relecture ; tout autre, si. */
async function writeDraft(tx: Tx, content: Locked, actor: Writer, body: Body, now: Date): Promise<number> {
  const authorIds = [...new Set([...content.authorIds, actor.userId])]
  const isOnline = content.published !== null && content.published.hash === hashBody(body)
  // « Corrections demandées » reste affiché jusqu'au prochain envoi
  const state = isOnline ? 'APPROVED' : content.state === 'CHANGES' ? 'CHANGES' : 'DRAFT'
  const { revision } = await tx.content.update({
    where: { id: content.id },
    data: { draft: body as Prisma.InputJsonObject, revision: { increment: 1 }, savedBy: actor.userId, savedAt: now, authorIds, state, ...isOnline ? { submittedId: content.publishedId } : {} },
    select: { revision: true },
  })
  return revision
}

export type Saved
  = | { status: 'saved', revision: number, state: string, problems: string[], drafts: string[] }
    | { status: 'conflict', revision: number, by: string | null, at: Date, draft: Body }
    | { status: 'unknown' }

const nameOf = async (tx: Tx, id: string | null) => id ? (await tx.user.findUnique({ where: { id }, select: { firstName: true } }))?.firstName ?? null : null

/**
 * Enregistre un brouillon. `revision` : celle que l'écran a lue. Si quelqu'un a écrit entre-temps, rien n'est écrasé, et la
 * seconde personne reçoit le texte de la première.
 */
export function saveDraft(db: PrismaClient, actor: Writer, id: string, revision: number, body: Body, now = new Date()): Promise<Saved> {
  return db.$transaction(async (tx): Promise<Saved> => {
    const content = await lockContent(tx, id)
    if (!content || !canWrite(actor, content)) return { status: 'unknown' }
    const before = content.draft as Body, left = { problems: findProblems(content.kind, content.key, body), drafts: findDrafts(body) }
    // Deux fois le même texte : une réponse perdue en route n'est pas un désaccord
    if (hashBody(before) === hashBody(body)) return { status: 'saved', revision: content.revision, state: content.state, ...left }
    if (content.revision !== revision) return { status: 'conflict', revision: content.revision, by: await nameOf(tx, content.savedBy), at: content.savedAt, draft: before }
    if (content.savedBy !== actor.userId || now.getTime() - content.savedAt.getTime() > CHECKPOINT) await keepVersion(tx, content, before)
    const next = await writeDraft(tx, content, actor, body, now)
    return { status: 'saved', revision: next, state: (await tx.content.findUniqueOrThrow({ where: { id }, select: { state: true } })).state, ...left }
  }, PATIENT)
}

/** La forme exacte de ce contenu, si cette personne peut l'écrire. */
export async function findBodySchema(db: PrismaClient, actor: Writer, id: string) {
  const content = await db.content.findUnique({ where: { id }, select: { kind: true, key: true, ownerId: true } })
  return content && canWrite(actor, content) ? getBodySchema(content.kind, content.key) : null
}

/** Reprend une ancienne version comme brouillon. Le texte remplacé reste dans l'historique. */
export function restoreVersion(db: PrismaClient, actor: Writer, id: string, versionId: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const content = await lockContent(tx, id)
    if (!content || !canWrite(actor, content)) return false
    const version = await tx.contentVersion.findFirst({ where: { id: versionId, contentId: id }, select: { body: true } })
    if (!version) return false
    // Un champ ajouté depuis est vide ; un champ retiré disparaît
    const body = getBodySchema(content.kind, content.key).safeParse(version.body)
    if (!body.success) return false
    await keepVersion(tx, content, content.draft as Body)
    await writeDraft(tx, content, actor, body.data, now)
    return true
  }, PATIENT)
}

export type Submitted = { status: 'done' } | { status: 'unknown' } | { status: 'incomplete', fields: string[] } | { status: 'draft', fields: string[] }
/** Fige le texte et le donne aux relecteurs du domaine. Un champ vide ou « À VALIDER » arrête tout ici. */
export function submitContent(db: PrismaClient, actor: Writer, id: string, now = new Date()): Promise<Submitted> {
  return db.$transaction(async (tx): Promise<Submitted> => {
    const content = await lockContent(tx, id)
    if (!content || !canWrite(actor, content)) return { status: 'unknown' }
    if (content.state === 'TO_REVIEW' || content.state === 'APPROVED') return { status: 'done' }
    const body = content.draft as Body
    const problems = findProblems(content.kind, content.key, body), drafts = findDrafts(body)
    if (problems.length) return { status: 'incomplete', fields: problems }
    if (drafts.length) return { status: 'draft', fields: drafts }
    const version = await keepVersion(tx, content, body)
    await tx.content.update({ where: { id }, data: { state: 'TO_REVIEW', submittedId: version.id } })
    await askReview(tx, content.domain, now)
    return { status: 'done' }
  }, PATIENT)
}

/** Un e-mail à chaque relecteur du domaine, sans nommer le texte. Profil : aux administrateurs. */
export async function askReview(tx: Tx, domain: 'HEALTH' | 'LEGAL' | 'TEAM', now: Date): Promise<void> {
  const people = await tx.user.findMany({
    where: { staffStatus: 'ACTIVE', ...domain === 'TEAM' ? { role: 'ADMIN' as const } : { role: 'REVIEWER' as const, reviewer: { is: { domains: { has: domain } } } } },
    select: { id: true },
  })
  await planAccountNotices(tx, 'REVIEW_ASKED', people.map(({ id }) => id), null, now)
}

/** Un contenu pour son éditeur : le brouillon, l'état, les remarques en cours. */
export async function readContent(db: PrismaClient, actor: Writer, id: string) {
  const content = await db.content.findUnique({ where: { id }, include: { owner: { select: { firstName: true, profile: true } }, submitted: { include: { reviews: { orderBy: { at: 'desc' }, take: 1 }, comments: { orderBy: { createdAt: 'asc' } } } }, published: { select: { id: true, number: true, hash: true } } } })
  if (!content || !canRead(actor, content)) return null
  const { submitted, published, owner } = content
  const parsed = getBodySchema(content.kind, content.key).safeParse(content.draft), body = parsed.success ? parsed.data : {}
  const ids = (submitted?.comments ?? []).map(({ authorId }) => authorId)
  const authors = new Map((await db.user.findMany({ where: { id: { in: [...ids, ...content.savedBy ? [content.savedBy] : []] } }, select: { id: true, firstName: true } })).map(user => [user.id, user.firstName]))
  const files = await db.contentFile.findMany({ where: { contentId: id, state: 'READY' }, orderBy: { createdAt: 'desc' }, select: { id: true, kind: true, label: true, size: true, width: true, height: true } })
  const review = submitted?.reviews[0]
  return {
    id, kind: content.kind, key: content.key, domain: content.domain, name: getContentName(content, getTitle(body), owner?.firstName), wasOnline: content.firstOnlineAt !== null,
    photoAgreed: Boolean(owner?.profile?.photoAgreedAt), trainingSeen: Boolean(owner?.profile?.trainingSeenAt && submitted && owner.profile.trainingHash === hashTraining(submitted.body as Body)), state: content.state, revision: content.revision, body,
    canWrite: canWrite(actor, content),
    savedAt: content.savedAt, savedBy: content.savedBy ? authors.get(content.savedBy) ?? null : null, isMine: content.savedBy === actor.userId,
    problems: findProblems(content.kind, content.key, body), drafts: findDrafts(body),
    online: published ? { number: published.number, at: content.publishedAt!, isCurrent: published.hash === hashBody(body) } : null,
    submittedId: submitted?.id ?? null,
    review: review ? { decision: review.decision, name: review.reviewerName, title: review.reviewerTitle, note: review.note, at: review.at } : null,
    comments: (submitted?.comments ?? []).map(({ id, field, quote, text, authorId, createdAt, resolvedAt }) => ({ id, field, quote, text, by: authors.get(authorId) ?? null, createdAt, isDone: resolvedAt !== null })),
    files,
  }
}
export type EditedContent = NonNullable<Awaited<ReturnType<typeof readContent>>>

/** L'historique, sans les textes : du plus récent au plus ancien. */
export async function listVersions(db: PrismaClient, actor: Writer, id: string) {
  const content = await db.content.findUnique({ where: { id }, select: { kind: true, ownerId: true, publishedId: true } })
  if (!content || !canRead(actor, content)) return null
  const rows = await db.contentVersion.findMany({ where: { contentId: id }, orderBy: { number: 'desc' }, take: 100, select: { id: true, number: true, createdAt: true, savedBy: true, reviews: { orderBy: { at: 'desc' }, take: 1, select: { decision: true, reviewerName: true, at: true } } } })
  const names = new Map((await db.user.findMany({ where: { id: { in: rows.flatMap(row => row.savedBy ?? []) } }, select: { id: true, firstName: true } })).map(user => [user.id, user.firstName]))
  return rows.map(({ savedBy, reviews: [review], ...row }) => ({ ...row, by: savedBy ? names.get(savedBy) ?? null : null, isOnline: row.id === content.publishedId, review: review ?? null }))
}
export async function readVersion(db: PrismaClient, actor: Writer, id: string, versionId: string) {
  const row = await db.contentVersion.findFirst({ where: { id: versionId, contentId: id }, select: { number: true, body: true, content: { select: { kind: true, ownerId: true } } } })
  return row && canRead(actor, row.content) ? { number: row.number, body: row.body as Body } : null
}

/** Une remarque traitée. Elle reste dans l'historique de la version. */
export async function resolveComment(db: PrismaClient, actor: Writer, commentId: string, isDone: boolean, now = new Date()): Promise<boolean> {
  const comment = await db.contentComment.findUnique({ where: { id: commentId }, select: { version: { select: { content: { select: { kind: true, ownerId: true } } } } } })
  if (!comment || !canWrite(actor, comment.version.content)) return false
  await db.contentComment.update({ where: { id: commentId }, data: { resolvedAt: isDone ? now : null } })
  return true
}

/** Une adresse de page courte, à partir du titre. Une adresse déjà prise reçoit un numéro. */
export const toSlug = (title: string) => title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('œ', 'oe').replaceAll('æ', 'ae').replace(/[^a-z0-9]+/g, '-').slice(0, 70).replace(/^-+|-+$/g, '')
export async function setArticleSlug(tx: Tx, id: string, title: string): Promise<void> {
  const base = toSlug(title) || 'article', taken = new Set((await tx.content.findMany({ where: { slug: { startsWith: base }, id: { not: id } }, select: { slug: true } })).map(({ slug }) => slug))
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  await tx.content.update({ where: { id }, data: { slug } })
}

export function createArticle(db: PrismaClient, actor: Writer, title: string, now = new Date()): Promise<string> {
  return db.$transaction(async (tx) => {
    const id = crypto.randomUUID(), key = `article:${id}`, author = await nameOf(tx, actor.userId)
    const body = getBodySchema('ARTICLE', key).parse({ title, author })
    await tx.content.create({ data: { id, kind: 'ARTICLE', key, domain: 'HEALTH', slug: id, draft: body as Prisma.InputJsonObject, savedBy: actor.userId, savedAt: now, authorIds: [actor.userId] } })
    await setArticleSlug(tx, id, title)
    return id
  })
}
/** Seulement un article jamais mis en ligne, avec ses images. Un article publié se retire, et son historique reste. */
export async function removeArticle(db: PrismaClient, id: string): Promise<boolean> {
  const files = await db.contentFile.findMany({ where: { contentId: id }, select: { assetId: true } })
  if ((await db.content.deleteMany({ where: { id, kind: 'ARTICLE', firstOnlineAt: null } })).count !== 1) return false
  for (const { assetId } of files) await eraseFiles(assetId)
  return true
}

/** Le profil de la doula, créé à sa première visite. */
export async function ensureProfile(db: PrismaClient, doulaId: string): Promise<string> {
  const key = `profile:${doulaId}`
  await db.content.createMany({ data: [{ kind: 'PROFILE', key, domain: 'TEAM', ownerId: doulaId, draft: getBodySchema('PROFILE', key).parse({}) as Prisma.InputJsonObject }], skipDuplicates: true })
  await db.doulaProfile.createMany({ data: [{ doulaId }], skipDuplicates: true })
  return (await db.content.findUniqueOrThrow({ where: { key }, select: { id: true } })).id
}
