import type { Prisma, PrismaClient, ReviewDomain } from '../../../prisma/generated/client'
import { writeBlocks } from '../../../shared/utils/blocks'
import type { Block } from '../../../shared/utils/blocks'
import { ALWAYS_ONLINE } from '../../../shared/utils/content-fields'
import type { Body, FileValue } from '../../../shared/utils/content-fields'
import { planAccountNotices } from '../account-notices'
import { recordEvent } from '../journal'
import { findDrafts, findMedicalFields, findProblems, getBodySchema, hashBody } from './clean'
import { getLineKinds, groupFixed } from './start'
import { getTitle, hashTraining } from './names'
import { askReview, lockContent, PATIENT, setArticleSlug } from './drafts'

type Tx = Prisma.TransactionClient
const DAY = 24 * 60 * 60_000
/**
 * Un relecteur arrivé depuis moins d'un jour peut approuver, mais rien ne se publie encore sur sa parole. Un compte
 * administrateur volé peut inviter un complice : ce jour, et l'e-mail envoyé à tous les administrateurs, laissent le temps d'agir.
 */
export const NEW_REVIEWER = DAY
/** Une relecture de santé vieillit. */
export const REVIEW_AGE = 365 * DAY
/** Écrit à la place du nom, tant que la personne n'a pas donné son accord. */
const HIDDEN_NAME = { HEALTH: 'une personne soignante', LEGAL: 'une personne juriste', TEAM: '' } satisfies Record<ReviewDomain, string>

export const isNew = (joinedAt: Date | null, now: Date) => !joinedAt || now.getTime() - joinedAt.getTime() < NEW_REVIEWER

export const readReviewer = async (db: PrismaClient | Tx, userId: string) => db.reviewer.findUniqueOrThrow({ where: { userId } })
/** Le nom montré sur le site : seulement avec son accord, relu à chaque affichage. */
export const getPublicName = ({ publicName, title, showNameAt }: { publicName: string, title: string, showNameAt: Date | null }, domain: ReviewDomain) => showNameAt && publicName ? `${publicName}, ${title}` : HIDDEN_NAME[domain]

/** Ce qu'un relecteur voit : les textes de son domaine envoyés à la relecture. Ni brouillon, ni personne d'autre que l'équipe. */
export const readable = (domains: ReviewDomain[]) => ({ domain: { in: domains }, kind: { not: 'PROFILE' }, submittedId: { not: null } }) satisfies Prisma.ContentWhereInput

export async function listReviews(db: PrismaClient, reviewerId: string, now = new Date()) {
  const reviewer = await readReviewer(db, reviewerId)
  const rows = await db.content.findMany({
    where: readable(reviewer.domains), orderBy: [{ kind: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, kind: true, key: true, state: true, authorIds: true, publishedId: true, submitted: { select: { id: true, body: true, createdAt: true, reviews: { orderBy: { at: 'desc' }, take: 1, select: { decision: true, at: true, reviewerId: true } } } } },
  })
  const lines = rows.map(({ submitted, authorIds, publishedId, ...row }) => {
    const review = submitted!.reviews[0]
    return {
      ...row, title: getTitle(submitted!.body as Body), since: submitted!.createdAt, isOnline: publishedId === submitted!.id,
      canDecide: !authorIds.includes(reviewerId), reviewedAt: review?.at ?? null,
      isOld: row.state === 'APPROVED' && review?.decision === 'APPROVED' && row.kind !== 'FIXED' && now.getTime() - review.at.getTime() > REVIEW_AGE,
    }
  })
  return { reviewer: { domains: reviewer.domains, publicName: reviewer.publicName, title: reviewer.title, showsName: reviewer.showNameAt !== null }, todo: lines.filter(({ state }) => state === 'TO_REVIEW'), old: lines.filter(({ isOld }) => isOld), done: lines.filter(({ state, isOld }) => state !== 'TO_REVIEW' && !isOld) }
}

/** Le texte exact à relire, celui qui est en ligne pour comparer, et les remarques. Hors de son domaine : comme s'il n'existait pas. */
export async function readReview(db: PrismaClient, reviewerId: string, id: string) {
  const reviewer = await readReviewer(db, reviewerId)
  const content = await db.content.findFirst({
    where: { id, ...readable(reviewer.domains) },
    include: { published: { select: { id: true, number: true, body: true } }, submitted: { include: { comments: { orderBy: { createdAt: 'asc' } }, reviews: { orderBy: { at: 'desc' } } } } },
  })
  if (!content) return null
  const { submitted, published } = content
  const parsed = getBodySchema(content.kind, content.key).safeParse(submitted!.body)
  return {
    id, kind: content.kind, key: content.key, domain: content.domain, state: content.state,
    version: { id: submitted!.id, number: submitted!.number, body: parsed.success ? parsed.data : {} },
    groups: content.kind === 'FIXED' && parsed.success ? groupFixed(content.key, parsed.data.texts as string[]) : null,
    kinds: content.kind === 'FIXED' && parsed.success ? getLineKinds(parsed.data.texts as string[]) : {},
    online: published && published.id !== submitted!.id ? { number: published.number, body: published.body as Body } : null,
    canDecide: content.state === 'TO_REVIEW' && !submitted!.authorIds.includes(reviewerId), isAuthor: submitted!.authorIds.includes(reviewerId),
    hasName: Boolean(reviewer.publicName && reviewer.title),
    comments: submitted!.comments.map(({ id, field, quote, text, authorId, createdAt, resolvedAt }) => ({ id, field, quote, text, isMine: authorId === reviewerId, createdAt, isDone: resolvedAt !== null })),
    reviews: submitted!.reviews.map(({ decision, reviewerName, reviewerTitle, note, at }) => ({ decision, name: reviewerName, title: reviewerTitle, note, at })),
  }
}

/** Une remarque sur un passage. Seulement pendant la relecture, sur la version envoyée. */
export function addComment(db: PrismaClient, reviewerId: string, id: string, { versionId, field, quote, text }: { versionId: string, field: string, quote: string, text: string }): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const reviewer = await readReviewer(tx, reviewerId), content = await lockContent(tx, id)
    if (!content || !reviewer.domains.includes(content.domain) || content.state !== 'TO_REVIEW' || content.submittedId !== versionId) return false
    if (!(field in (content.submitted!.body as Body)) || await tx.contentComment.count({ where: { versionId } }) >= 200) return false
    await tx.contentComment.create({ data: { versionId, field, quote, text, authorId: reviewerId } })
    return true
  }, PATIENT)
}
export const removeComment = async (db: PrismaClient, reviewerId: string, commentId: string) =>
  (await db.contentComment.deleteMany({ where: { id: commentId, authorId: reviewerId, version: { submittedAs: { is: { state: 'TO_REVIEW' } } } } })).count === 1

export type Decision = 'done' | 'unknown' | 'changed' | 'author' | 'name' | 'reason'
/**
 * Approuver, ou demander des corrections. `versionId` : le texte que la personne avait sous les yeux. S'il a changé entre-temps,
 * rien n'est enregistré. Personne n'approuve un texte qu'il a écrit, même en partie, même il y a longtemps.
 */
export function decideReview(db: PrismaClient, reviewerId: string, id: string, { versionId, decision, note }: { versionId: string, decision: 'APPROVED' | 'CHANGES', note: string }, now = new Date()): Promise<Decision> {
  return db.$transaction(async (tx) => {
    const reviewer = await readReviewer(tx, reviewerId), content = await lockContent(tx, id)
    if (!content || !reviewer.domains.includes(content.domain) || !content.submitted) return 'unknown'
    if (content.state !== 'TO_REVIEW' || content.submittedId !== versionId) return 'changed'
    if (content.submitted.authorIds.includes(reviewerId) || content.authorIds.includes(reviewerId)) return 'author'
    if (!reviewer.publicName || !reviewer.title) return 'name'
    const comments = await tx.contentComment.count({ where: { versionId } })
    if (decision === 'CHANGES' && !note && !comments) return 'reason'
    await tx.contentReview.create({ data: { versionId, reviewerId, decision, note, reviewerName: reviewer.publicName, reviewerTitle: reviewer.title, at: now } })
    // Un texte du code est déjà sur le site : l'approbation suffit
    const isFixed = content.kind === 'FIXED' && decision === 'APPROVED'
    await tx.content.update({ where: { id }, data: { state: decision, ...isFixed ? { publishedId: versionId, publishedAt: now, firstOnlineAt: content.firstOnlineAt ?? now } : {} } })
    // Une relecture refaite, un an après : la page montre la nouvelle date, sans rien publier de plus
    if (decision === 'APPROVED' && content.publishedId === versionId && !isNew(reviewer.joinedAt, now)) await signOnline(tx, content.key, { reviewerName: getPublicName(reviewer, content.domain), reviewedAt: now })
    const authors = await tx.user.findMany({ where: { staffStatus: 'ACTIVE', role: 'ADMIN' }, select: { id: true } })
    await planAccountNotices(tx, 'REVIEW_DONE', authors.map(({ id }) => id), null, now)
    await recordEvent(tx, { actorId: reviewerId, action: decision === 'APPROVED' ? 'content_approved' : 'content_refused', targetId: id, details: { content: content.key, version: content.submitted.number } })
    return 'done'
  }, PATIENT)
}

/** Une relecture ancienne : la même version repart chez les relecteurs. Celle qui est en ligne y reste. */
export function askAgain(db: PrismaClient, id: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const content = await lockContent(tx, id)
    if (!content || content.state !== 'APPROVED' || content.domain === 'TEAM' || !content.submittedId) return false
    await tx.content.update({ where: { id }, data: { state: 'TO_REVIEW' } })
    await askReview(tx, content.domain, now)
    return true
  }, PATIENT)
}

export type Published = 'done' | 'unknown' | 'changed' | 'not-approved' | 'incomplete' | 'new-reviewer' | 'medical' | 'photo'
/**
 * Met en ligne la version approuvée, et elle seule. Tout est vérifié ici, puis une seconde fois par la base. Le brouillon
 * n'entre jamais en compte. `versionId` : le texte que l'administrateur a sous les yeux. Une doula qui renvoie son profil
 * pendant qu'il le lit ne fait pas passer un texte jamais vu.
 */
export function publishContent(db: PrismaClient, adminId: string, id: string, versionId: string, now = new Date()): Promise<Published> {
  return db.$transaction(async (tx): Promise<Published> => {
    const content = await lockContent(tx, id)
    if (!content || content.kind === 'FIXED') return 'unknown'
    const { submitted: version } = content
    if (!version) return 'not-approved'
    if (version.id !== versionId) return 'changed'
    const body = version.body as Body
    if (hashBody(body) !== version.hash) throw new Error('content_hash')
    let review: { reviewerId: string, at: Date, name: string } | null = null
    if (content.domain === 'TEAM') {
      // Profil : l'administrateur vérifie en publiant. Il n'a pas pu l'écrire.
      if (content.state !== 'TO_REVIEW' && content.state !== 'APPROVED') return 'not-approved'
      const profile = await tx.doulaProfile.findUnique({ where: { doulaId: content.ownerId! } })
      if (!profile?.photoAgreedAt) return 'photo'
      if (findMedicalFields(body).length && !(profile.trainingSeenAt && profile.trainingHash === hashTraining(body))) return 'medical'
    }
    else {
      if (content.state !== 'APPROVED') return 'not-approved'
      const approval = await tx.contentReview.findFirst({ where: { versionId: version.id }, orderBy: { at: 'desc' } })
      if (approval?.decision !== 'APPROVED') return 'not-approved'
      const reviewer = await tx.reviewer.findUnique({ where: { userId: approval.reviewerId }, include: { user: { select: { staffStatus: true } } } })
      if (reviewer?.user.staffStatus !== 'ACTIVE') return 'not-approved'
      if (isNew(reviewer.joinedAt, now)) return 'new-reviewer'
      review = { reviewerId: approval.reviewerId, at: approval.at, name: getPublicName(reviewer, content.domain) }
    }
    if (findProblems(content.kind, content.key, body).length || findDrafts(body).length) return 'incomplete'
    if (content.kind === 'ARTICLE' && !content.firstOnlineAt) await setArticleSlug(tx, id, getTitle(body))
    await tx.content.update({ where: { id }, data: { state: 'APPROVED', publishedId: version.id, publishedAt: now, firstOnlineAt: content.firstOnlineAt ?? now } })
    if (review) await project(tx, content.key, body, review, now)
    await recordEvent(tx, { actorId: adminId, action: 'content_published', targetId: id, details: { content: content.key, version: version.number } })
    return 'done'
  }, PATIENT)
}

/** Modules et messages de la semaine : la version en ligne est recopiée là où le programme et le worker la lisent. */
async function project(tx: Tx, key: string, body: Body, review: { at: Date, name: string }, now: Date): Promise<void> {
  const [kind, name] = key.split(':') as [string, string]
  const text = body as Record<string, string>
  const state = { isHealthContent: true, reviewerName: review.name, reviewedAt: review.at, publishedAt: now }
  if (kind === 'module') {
    const { id: moduleId } = await tx.module.findUniqueOrThrow({ where: { slug: name }, select: { id: true } })
    const values = { video: body.video, audio: body.audio, sheet: body.sheet } as Record<string, FileValue | null>
    const files = await tx.contentFile.findMany({ where: { id: { in: Object.values(values).flatMap(value => value?.file ?? []) }, state: 'READY' }, select: { id: true, assetId: true } })
    const assetOf = (field: string) => {
      const value = values[field], file = files.find(({ id }) => id === value?.file)
      if (value && !file) throw new Error('content_file')
      return file?.assetId ?? null
    }
    const data = {
      title: text.title!, summary: text.summary!, body: writeBlocks(body.body as Block[]), transcript: writeBlocks(body.transcript as Block[]), captions: text.captions!, weeklyAction: text.weeklyAction!,
      videoAssetId: assetOf('video'), audioAssetId: assetOf('audio'), sheetAssetId: assetOf('sheet'), videoSeconds: values.video?.seconds ?? null, audioSeconds: values.audio?.seconds ?? null,
      sources: body.sources as Prisma.InputJsonArray, ...state,
    }
    await tx.moduleTranslation.upsert({ where: { moduleId_locale: { moduleId, locale: 'FR' } }, create: { moduleId, locale: 'FR', ...data }, update: data })
  }
  if (kind === 'weekly') {
    const [stage, week] = name.split('-') as ['PREGNANCY' | 'POSTPARTUM', string]
    const where = { stage_week: { stage, week: Number(week) } }
    const { id: weeklyMessageId } = await tx.weeklyMessage.upsert({ where, create: { stage, week: Number(week) }, update: {}, select: { id: true } })
    const data = { title: text.title!, body: text.body!, action: text.action!, link: text.link || null, ...state }
    await tx.weeklyMessageTranslation.upsert({ where: { weeklyMessageId_locale: { weeklyMessageId, locale: 'FR' } }, create: { weeklyMessageId, locale: 'FR', ...data }, update: data })
  }
}
const getTranslation = (key: string) => {
  const [kind, name] = key.split(':') as [string, string], [stage, week] = name.split('-') as ['PREGNANCY' | 'POSTPARTUM', string]
  return kind === 'module' ? { module: { slug: name } } : { weeklyMessage: { stage, week: Number(week) } }
}

/** Qui a relu, et quand : sur ce qui est déjà en ligne. */
async function signOnline(tx: Tx, key: string, data: { reviewerName: string, reviewedAt?: Date }): Promise<void> {
  if (key.startsWith('module:')) await tx.moduleTranslation.updateMany({ where: { ...getTranslation(key) as Prisma.ModuleTranslationWhereInput, publishedAt: { not: null } }, data })
  if (key.startsWith('weekly:')) await tx.weeklyMessageTranslation.updateMany({ where: { ...getTranslation(key) as Prisma.WeeklyMessageTranslationWhereInput, publishedAt: { not: null } }, data })
}

/**
 * Un relecteur dont l'accès s'arrête : ce qu'il a approuvé et qui n'est pas encore en ligne repart en relecture. Arrivé depuis
 * moins d'un jour, sa parole n'a jamais compté, et ne comptera jamais : tout ce qu'il a approuvé repart, même ce qui est en ligne.
 */
export async function dropApprovals(tx: Tx, reviewerId: string, now: Date): Promise<void> {
  const isVoid = isNew((await readReviewer(tx, reviewerId)).joinedAt, now)
  // Sans date d'arrivée, le délai d'un jour ne se termine pas tout seul après son départ
  if (isVoid) await tx.reviewer.update({ where: { userId: reviewerId }, data: { joinedAt: null } })
  const rows = await tx.content.findMany({ where: { state: 'APPROVED', domain: { not: 'TEAM' }, submitted: { is: { reviews: { some: { reviewerId } } } } }, select: { id: true, domain: true, submittedId: true, publishedId: true, submitted: { select: { reviews: { orderBy: { at: 'desc' }, take: 1, select: { reviewerId: true } } } } } })
  for (const { id, domain, submittedId, publishedId, submitted } of rows) {
    if (submitted!.reviews[0]!.reviewerId !== reviewerId) continue
    if (publishedId === submittedId && !isVoid) continue
    await tx.content.update({ where: { id }, data: { state: 'TO_REVIEW' } })
    await askReview(tx, domain, now)
  }
}

/** Retire un contenu du site. L'approbation de cette version reste : elle peut revenir telle quelle, tant que la personne relit pour le site. */
export function unpublishContent(db: PrismaClient, adminId: string, id: string, now = new Date()): Promise<'done' | 'unknown' | 'needed'> {
  return db.$transaction(async (tx) => {
    const content = await lockContent(tx, id)
    if (!content?.publishedId) return 'unknown'
    if (ALWAYS_ONLINE.includes(content.kind)) return 'needed'
    await tx.content.update({ where: { id }, data: { publishedId: null, publishedAt: null } })
    if (content.state === 'APPROVED' && content.domain !== 'TEAM') {
      const approval = await tx.contentReview.findFirst({ where: { versionId: content.submittedId! }, orderBy: { at: 'desc' }, select: { reviewerId: true } })
      if (!approval || !await tx.user.count({ where: { id: approval.reviewerId, staffStatus: 'ACTIVE' } })) {
        await tx.content.update({ where: { id }, data: { state: 'TO_REVIEW' } })
        await askReview(tx, content.domain, now)
      }
    }
    if (content.kind === 'MODULE') await tx.moduleTranslation.updateMany({ where: getTranslation(content.key) as Prisma.ModuleTranslationWhereInput, data: { publishedAt: null } })
    if (content.kind === 'WEEKLY') await tx.weeklyMessageTranslation.updateMany({ where: getTranslation(content.key) as Prisma.WeeklyMessageTranslationWhereInput, data: { publishedAt: null } })
    await recordEvent(tx, { actorId: adminId, action: 'content_unpublished', targetId: id, details: { content: content.key } })
    return 'done'
  }, PATIENT)
}

/** Profil : l'administrateur demande une correction à la doula. */
export function returnProfile(db: PrismaClient, adminId: string, id: string, note: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const content = await lockContent(tx, id)
    if (content?.kind !== 'PROFILE' || content.state !== 'TO_REVIEW') return false
    const { firstName } = await tx.user.findUniqueOrThrow({ where: { id: adminId }, select: { firstName: true } })
    await tx.contentReview.create({ data: { versionId: content.submittedId!, reviewerId: adminId, decision: 'CHANGES', note, reviewerName: firstName, reviewerTitle: '', at: now } })
    await tx.content.update({ where: { id }, data: { state: 'CHANGES' } })
    await planAccountNotices(tx, 'REVIEW_DONE', [content.ownerId!], null, now)
    await recordEvent(tx, { actorId: adminId, action: 'content_refused', targetId: id, details: { content: content.key, version: content.submitted!.number } })
    return true
  }, PATIENT)
}

/** « Justificatif vu » : pour le texte de formation que l'administrateur a sous les yeux, et lui seul. */
export function markTraining(db: PrismaClient, adminId: string, id: string, versionId: string, isSeen: boolean, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const content = await lockContent(tx, id)
    if (content?.kind !== 'PROFILE' || content.submittedId !== versionId || !content.ownerId) return false
    const body = content.submitted!.body as Body
    if (isSeen && !String(body.training ?? '')) return false
    await tx.doulaProfile.update({ where: { doulaId: content.ownerId }, data: isSeen ? { trainingSeenAt: now, trainingSeenBy: adminId, trainingHash: hashTraining(body) } : { trainingSeenAt: null, trainingSeenBy: null, trainingHash: null } })
    await recordEvent(tx, { actorId: adminId, action: isSeen ? 'training_seen' : 'training_unseen', targetId: content.ownerId })
    return true
  }, PATIENT)
}

/** Nom, qualité et accord du relecteur. Un accord retiré enlève le nom de toutes les pages, tout de suite. */
export function saveReviewer(db: PrismaClient, userId: string, { publicName, title, showsName }: { publicName: string, title: string, showsName: boolean }, now = new Date()): Promise<void> {
  return db.$transaction(async (tx) => {
    const before = await readReviewer(tx, userId)
    const reviewer = await tx.reviewer.update({ where: { userId }, data: { publicName, title, showNameAt: showsName ? before.showNameAt ?? now : null } })
    const versions = await tx.contentVersion.findMany({ where: { publishedAs: { isNot: null }, reviews: { some: { reviewerId: userId } } }, select: { content: { select: { key: true, domain: true } }, reviews: { orderBy: { at: 'desc' }, take: 1, select: { reviewerId: true } } } })
    for (const { content: { key, domain }, reviews } of versions) if (reviews[0]!.reviewerId === userId) await signOnline(tx, key, { reviewerName: getPublicName(reviewer, domain) })
  }, PATIENT)
}
