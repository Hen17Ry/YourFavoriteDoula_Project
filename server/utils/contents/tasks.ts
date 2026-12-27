import texts from '../../../i18n/pages/contenus.fr.json' with { type: 'json' }
import type { PrismaClient } from '../../../prisma/generated/client'
import { getFields, SINGLE_CONTENTS } from '../../../shared/utils/content-fields'
import type { Body, ContentKind } from '../../../shared/utils/content-fields'
import { MODULE_SLUGS } from '../../../shared/utils/program'
import { isLivePayment } from '../payments'
import { readPrices, readSettings } from '../settings'
import { findDrafts, findProblems, getBodySchema, getEmpty, hashBody } from './clean'
import { getContentName, getTitle, say } from './names'
import { isNew, REVIEW_AGE } from './review'
import { FIXED_TEXTS, listWeeks } from './start'

/**
 * Tout ce qui manque avant de publier. La page « Avant de publier », « pnpm check:publication » et le « noindex » lisent cette
 * liste, et rien d'autre. `blocks` : empêche la publication du site ; sinon, c'est un rappel.
 */
export type Who = 'admin' | 'doula' | 'health' | 'legal'
export type Big = 'modules' | 'weekly'
export interface Task { who: Who, name: string, detail: string, blocks: boolean, href: string | null, group: Big | null }
export interface CodeIssue { where: string }

const t = texts.tasks
export const nameFields = (names: string[]) => names.map(name => (texts.fields as Record<string, { label: string }>)[name]?.label.toLowerCase() ?? name).join(', ')

/** Tous les contenus, avec ce qui manque à chacun. */
export async function listContents(db: PrismaClient, now = new Date()) {
  const rows = await db.content.findMany({
    orderBy: [{ kind: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
    include: { owner: { select: { id: true, firstName: true, staffStatus: true } }, published: { select: { hash: true, reviews: { where: { decision: 'APPROVED' }, orderBy: { at: 'desc' }, select: { at: true, reviewerId: true } } } }, submitted: { select: { body: true, reviews: { orderBy: { at: 'desc' }, take: 1, select: { reviewerId: true, decision: true } } } } },
  })
  const newcomers = new Set((await db.reviewer.findMany({ select: { userId: true, joinedAt: true } })).filter(({ joinedAt }) => isNew(joinedAt, now)).map(({ userId }) => userId))
  return rows.map(({ draft, published, submitted, owner, ...row }) => {
    const parsed = getBodySchema(row.kind, row.key).safeParse(draft), body: Body = parsed.success ? parsed.data : {}
    const empty = Object.fromEntries(getFields(row.kind, row.key).map(field => [field.name, field.name === 'title' ? body.title : getEmpty(field)]))
    // Texte du code : c'est le code d'aujourd'hui qui compte, pas la copie de la base
    const current = row.kind === 'FIXED' ? hashBody({ texts: FIXED_TEXTS[row.key] ?? [] }) : null
    const hasNewReviewer = row.state === 'APPROVED' && newcomers.has(submitted?.reviews[0]?.reviewerId ?? '')
    const isOnline = row.publishedId !== null && (current === null || (published?.hash === current && row.state !== 'TO_REVIEW' && published.reviews.some(({ reviewerId }) => !newcomers.has(reviewerId))))
    return {
      id: row.id, kind: row.kind, key: row.key, domain: row.domain, state: row.state, savedAt: row.savedAt, publishedAt: row.publishedAt, firstOnlineAt: row.firstOnlineAt,
      name: getContentName(row, getTitle(body), owner?.firstName), owner, isOnline, hasChanges: row.publishedId !== null && (row.publishedId !== row.submittedId || row.state !== 'APPROVED'),
      isEmpty: hashBody(body) === hashBody(empty), problems: findProblems(row.kind, row.key, body), drafts: findDrafts(body),
      isOld: row.domain === 'HEALTH' && row.kind !== 'FIXED' && isOnline && now.getTime() - (published?.reviews.find(({ reviewerId }) => !newcomers.has(reviewerId))?.at.getTime() ?? 0) > REVIEW_AGE,
      hasNewReviewer,
    }
  })
}
export type ContentLine = Awaited<ReturnType<typeof listContents>>[number]

/** Qui doit agir maintenant sur ce contenu, et pour quoi faire. Null : rien à faire. */
function getStep(line: ContentLine): { who: Who, detail: string } | null {
  const reviewer = line.domain === 'LEGAL' ? 'legal' as const : 'health' as const
  if (line.kind === 'FIXED') return line.isOnline ? null : line.hasNewReviewer ? { who: 'admin', detail: t.newReviewer } : { who: reviewer, detail: t.reviewCode }
  if (line.isOnline && !line.hasChanges) return null
  switch (line.state) {
    case 'TO_REVIEW': return { who: reviewer, detail: t.review }
    case 'CHANGES': return { who: 'admin', detail: t.corrections }
    case 'APPROVED': return { who: 'admin', detail: line.hasNewReviewer ? t.newReviewer : t.publish }
    default: return { who: 'admin', detail: line.isEmpty ? t.empty : [line.problems.length && say(t.missing, { fields: nameFields(line.problems) }), line.drafts.length && say(t.draft, { fields: nameFields(line.drafts) })].filter(Boolean).join('. ') || t.send }
  }
}

export async function listTasks(db: PrismaClient, codeIssues: CodeIssue[], now = new Date()): Promise<Task[]> {
  const lines = await listContents(db, now), tasks: Task[] = []
  const add = (who: Who, name: string, detail: string, more: Partial<Task> = {}) => tasks.push({ who, name, detail, blocks: true, href: null, group: null, ...more })
  const names = t.names

  const expected = [...MODULE_SLUGS.map(slug => `module:${slug}`), ...listWeeks().map(({ stage, week }) => `weekly:${stage}-${week}`), ...SINGLE_CONTENTS.map(({ key }) => key)]
  if (expected.some(key => !lines.some(line => line.key === key))) add('admin', names.prepare, t.prepare)

  for (const line of lines) {
    if (line.kind === 'PROFILE') continue
    const step = getStep(line), group = line.kind === 'MODULE' ? 'modules' as const : line.kind === 'WEEKLY' ? 'weekly' as const : null
    const href = `/admin/contenus/${line.id}`
    // Un article n'est jamais obligatoire, et une correction en cours laisse l'ancienne version en ligne
    if (step) add(step.who, line.name, step.detail, { blocks: !line.isOnline && line.kind !== 'ARTICLE', href, group })
    else if (line.isOld) add('health', line.name, t.old, { blocks: false, href, group })
  }

  const doulas = await db.user.findMany({ where: { role: 'DOULA', staffStatus: 'ACTIVE' }, orderBy: [{ firstName: 'asc' }, { id: 'asc' }], select: { id: true, firstName: true, profile: { select: { photoAgreedAt: true } } } })
  const isShown = ({ id, profile }: typeof doulas[number]) => Boolean(profile?.photoAgreedAt) && lines.some(line => line.owner?.id === id && line.isOnline)
  const someone = doulas.some(isShown)
  for (const doula of doulas) {
    const line = lines.find(({ owner }) => owner?.id === doula.id), name = say(texts.profile, { name: doula.firstName })
    if (line?.state === 'TO_REVIEW') add('admin', name, t.profileCheck, { blocks: !someone, href: `/admin/contenus/${line.id}` })
    else if (!isShown(doula)) add('doula', name, t.profileMissing, { blocks: !someone, href: `/admin/doulas/${doula.id}` })
  }
  if (!doulas.length) add('admin', names.doulas, t.nobody, { href: '/admin/doulas' })

  const { contactEmail } = await readSettings(db), { group, solo } = await readPrices(db)
  if (!group) add('admin', names.price, say(t.price, { offer: t.group }), { href: '/admin/offres' })
  if (!solo) add('admin', names.price, say(t.price, { offer: t.solo }), { href: '/admin/offres' })
  if (!contactEmail || /@(?:.*\.)?example\.|exemple|fictif/i.test(contactEmail)) add('admin', names.contact, t.contact, { href: '/admin/reglages' })
  // La vente reste bloquée jusqu'au bout de la liste « Passer en réel » de docs/stripe.md : un petit achat réel, puis son remboursement
  if (!isLivePayment()) add('admin', names.payment, t.payment)
  else if (!await db.refund.count({ where: { status: 'SUCCEEDED', providerRefundId: { not: { startsWith: 'test_' } } } })) add('admin', names.payment, t.firstSale)
  // Étape 13 : celle-ci disparaît avec le vrai service de vidéos
  add('admin', names.media, t.media)
  for (const { where } of codeIssues) add('admin', names.code, say(t.code, { where }))
  for (const domain of ['HEALTH', 'LEGAL'] as const) {
    if (!await db.user.count({ where: { role: 'REVIEWER', staffStatus: { not: 'DISABLED' }, reviewer: { is: { domains: { has: domain } } } } })) add('admin', texts.tasks.who[domain === 'HEALTH' ? 'health' : 'legal'], say(t.noReviewer, { domain: t.domains[domain] }), { href: '/admin/relecteurs', blocks: false })
  }
  return tasks
}

/** Les deux plus gros morceaux d'abord : combien sont en ligne, sur combien. */
export async function readPublication(db: PrismaClient, codeIssues: CodeIssue[], now = new Date()) {
  const tasks = await listTasks(db, codeIssues, now), online = (kind: ContentKind) => db.content.count({ where: { kind, publishedId: { not: null } } })
  return {
    tasks, isReady: !tasks.some(({ blocks }) => blocks),
    progress: { modules: { done: await online('MODULE'), total: MODULE_SLUGS.length }, weekly: { done: await online('WEEKLY'), total: listWeeks().length } },
  }
}
