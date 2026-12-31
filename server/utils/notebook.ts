import { randomUUID } from 'node:crypto'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { CONSENT_VERSIONS } from '../../shared/utils/consents'
import { isEmptyDraft } from '../../shared/utils/notebook'
import type { Answer, Draft, PlanKind, Prompt } from '../../shared/utils/notebook'
import { activeConsent, grantConsent, lockUser, withdrawConsent } from './account'
import { findCare, lockCare } from './care'
import { readAlert } from './contents/published'
import { findClient } from './messages'
import { findPrompt, readPlanContent, readVisitContent } from './notebook-contents'
import { findPlan, findVisit, listPlans, listVisits, writePlan } from './notebook-store'
import type { Db } from './notebook-store'
import { isPaused } from './pause'

type Tx = Prisma.TransactionClient
const PATIENT = { maxWait: 10_000, timeout: 15_000 }
export const ANSWERS_MAX = 80
export type Subject = 'plan' | 'visit'

/** Une seule écriture à la fois par compte : deux onglets passent l'un après l'autre. */
export const lockNotebook = <T>(db: PrismaClient, userId: string, work: (tx: Tx) => Promise<T>): Promise<T> => db.$transaction(async (tx) => {
  await lockUser(tx, userId)
  return work(tx)
}, PATIENT)
export const hasNotebook = async (db: Db, userId: string) => Boolean(await activeConsent(db as Tx, userId, 'NOTEBOOK'))
/** Commencer demande un accompagnement en cours, suspendu ou non. Ce qui existe déjà reste à elle, même après. */
export const canStart = async (db: Db, userId: string, now: Date) => await findCare(db, userId, now) !== null

export const acceptNotebook = (db: PrismaClient, userId: string) => lockNotebook(db, userId, async (tx) => {
  // Un accord donné sur un texte plus ancien est remplacé : la nouvelle ligne dit ce qu'elle vient de lire
  if (await tx.consent.findFirst({ where: { userId, type: 'NOTEBOOK', withdrawnAt: null, textVersion: CONSENT_VERSIONS.NOTEBOOK }, select: { id: true } })) return
  await withdrawConsent(tx, userId, 'NOTEBOOK')
  await grantConsent(tx, userId, 'NOTEBOOK')
})
/** Retire l'accord et efface tout le carnet. Les partages partent avec. */
export const eraseNotebook = (db: PrismaClient, userId: string) => lockNotebook(db, userId, async (tx) => {
  await withdrawConsent(tx, userId, 'NOTEBOOK')
  await tx.plan.deleteMany({ where: { userId } })
  await tx.medicalVisit.deleteMany({ where: { userId } })
  await tx.callQuestion.deleteMany({ where: { userId } })
})

/** Ce qu'elle partage en ce moment, avec sa doula actuelle et pour cet accompagnement. Le reste ne compte plus. */
async function listShared(db: Db, motherId: string, now: Date) {
  const care = await findCare(db, motherId, now)
  const rows = care ? await db.notebookShare.findMany({ where: { motherId, doulaId: care.doulaId, enrollmentId: care.id, withdrawnAt: null }, select: { planId: true, visitId: true, grantedAt: true } }) : []
  return {
    doula: care && care.doula.staffStatus === 'ACTIVE' ? { id: care.doulaId, firstName: care.doula.firstName } : null,
    since: new Map(rows.map(({ planId, visitId, grantedAt }) => [(planId ?? visitId)!, grantedAt])),
  }
}
const readShare = async (db: Db, motherId: string, id: string | null, now: Date) => {
  const { doula, since } = await listShared(db, motherId, now)
  return { doula, since: id ? since.get(id) ?? null : null }
}

/** L'accueil du carnet : ce qui existe, sans en montrer le contenu. */
export async function readNotebook(db: PrismaClient, userId: string, now = new Date()) {
  const [plans, visits, { since }] = [await listPlans(db, userId), await listVisits(db, userId), await listShared(db, userId, now)]
  const ready = { BIRTH: await readPlanContent(db, 'BIRTH') !== null, POSTPARTUM: await readPlanContent(db, 'POSTPARTUM') !== null }
  const next = visits.find(({ startsAt }) => startsAt && startsAt > now)
  return {
    accepted: await hasNotebook(db, userId), canStart: await canStart(db, userId, now), ready,
    plans: plans.map(({ id, type, updatedAt, answers }) => ({ id, type, updatedAt, isStarted: Object.keys(answers).length > 0, isShared: since.has(id) })),
    visits: { count: visits.length, next: next ? { startsAt: next.startsAt!, timezone: next.timezone } : null },
  }
}

/** Un plan : les questions publiées, ses réponses, et avec qui elle le partage. */
export async function readPlan(db: PrismaClient, userId: string, type: PlanKind, now = new Date()) {
  const plan = await findPlan(db, userId, { type }), content = await readPlanContent(db, type)
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
  return {
    type, timezone, id: plan?.id ?? null, updatedAt: plan?.updatedAt ?? null, content, answers: Object.values(plan?.answers ?? {}), share: await readShare(db, userId, plan?.id ?? null, now),
    accepted: await hasNotebook(db, userId), canStart: await canStart(db, userId, now),
    /** Les signes d'alerte ont leur propre page. Avant leur relecture, le lien le dit. */
    alertReviewed: (await readAlert(db)).review !== null,
  }
}

const isSame = (a: Draft, b: Draft) => JSON.stringify([a.state, a.picks, a.text, a.people.map(({ name, phone, role }) => [name, phone, role])]) === JSON.stringify([b.state, b.picks, b.text, b.people.map(({ name, phone, role }) => [name, phone, role])])
const fits = ({ picks, people }: Draft, { format, choices }: Prompt) =>
  picks.every(pick => choices.includes(pick)) && new Set(picks).size === picks.length && (format === 'many' || picks.length <= (format === 'one' ? 1 : 0)) && (format === 'people' || !people.length)

export type SaveResult = { status: 'done', answer: Answer | null, id: string | null } | { status: 'conflict', current: Answer | null } | { status: 'closed' | 'consent' | 'changed' | 'invalid' }
/**
 * Enregistre une réponse. `rev` : celle que son écran connaissait. Si la réponse a changé ailleurs, rien n'est écrit : l'écran
 * lui montre les deux. La même écriture, répétée par le réseau, est acceptée sans rien changer. Une réponse vidée disparaît.
 */
export function saveAnswer(db: PrismaClient, userId: string, { type, promptId, number, rev, draft }: { type: PlanKind, promptId: string, number: number, rev: string | null, draft: Draft }, now = new Date()): Promise<SaveResult> {
  return lockNotebook(db, userId, async (tx): Promise<SaveResult> => {
    if (!await activeConsent(tx, userId, 'NOTEBOOK')) return { status: 'consent' }
    const plan = await findPlan(tx, userId, { type }), answers = { ...plan?.answers }, current = answers[promptId] ?? null, id = plan?.id ?? null
    if ((current?.rev ?? null) !== rev) return (current ? isSame(current, draft) : isEmptyDraft(draft)) ? { status: 'done', answer: current, id } : { status: 'conflict', current }
    if (isEmptyDraft(draft)) {
      if (!current) return { status: 'done', answer: null, id }
      const { [promptId]: _, ...rest } = answers
      return { status: 'done', answer: null, id: await writePlan(tx, userId, type, id, rest, now) }
    }
    if (!plan && !await canStart(tx, userId, now)) return { status: 'closed' }
    const prompt = await findPrompt(db, type, number, promptId)
    if (!prompt) return { status: 'changed' }
    if (!fits(draft, prompt)) return { status: 'invalid' }
    const answer: Answer = { ...draft, promptId, number, theme: prompt.theme, prompt: prompt.prompt, short: prompt.short, format: prompt.format, rev: randomUUID(), at: now.toISOString() }
    answers[promptId] = answer
    if (Object.keys(answers).length > ANSWERS_MAX) return { status: 'invalid' }
    return { status: 'done', answer, id: await writePlan(tx, userId, type, id, answers, now) }
  })
}

/** Supprime un plan ou un rendez-vous, et ses partages. False : il n'existe pas, ou pas chez elle. */
export const removeItem = (db: PrismaClient, userId: string, kind: Subject, id: string): Promise<boolean> => lockNotebook(db, userId, async (tx) => {
  const { count } = kind === 'plan' ? await tx.plan.deleteMany({ where: { id, userId } }) : await tx.medicalVisit.deleteMany({ where: { id, userId } })
  return count > 0
})

/**
 * Son accord, pour cet élément et cette doula : celle qu'elle avait sous les yeux. Si sa doula vient de changer, rien n'est
 * partagé. Un arrêt compte dès la demande suivante de la doula.
 */
export function shareItem(db: PrismaClient, motherId: string, { kind, id, doulaId, on }: { kind: Subject, id: string, doulaId: string, on: boolean }, now = new Date()): Promise<'done' | 'same' | 'changed' | 'unknown'> {
  return lockNotebook(db, motherId, async (tx) => {
    const subject = kind === 'plan' ? { planId: id } : { visitId: id }
    if (!await (kind === 'plan' ? tx.plan.count({ where: { id, userId: motherId } }) : tx.medicalVisit.count({ where: { id, userId: motherId } }))) return 'unknown'
    const active = { ...subject, motherId, withdrawnAt: null }
    if (!on) return (await tx.notebookShare.updateMany({ where: active, data: { withdrawnAt: now } })).count ? 'done' : 'same'
    // L'accompagnement est verrouillé : un changement de doula passe avant, ou ferme ce partage juste après
    if (!await lockCare(tx, doulaId, motherId, now)) return 'changed'
    const care = (await findCare(tx, motherId, now))!
    if (care.doula.staffStatus !== 'ACTIVE') return 'changed'
    if (await tx.notebookShare.count({ where: { ...active, doulaId, enrollmentId: care.id } })) return 'same'
    await tx.notebookShare.updateMany({ where: active, data: { withdrawnAt: now } })
    await tx.notebookShare.create({ data: { ...subject, motherId, doulaId, enrollmentId: care.id, grantedAt: now } })
    return 'done'
  })
}

/** Ce que la doula lit : seulement ce que cette cliente lui partage maintenant. Null : pas sa cliente. */
export async function readSharedNotebook(db: PrismaClient, doulaId: string, enrollmentId: string, now = new Date()) {
  const client = await findClient(db, doulaId, enrollmentId, now)
  if (!client) return null
  const { motherId, firstName } = client, care = await findCare(db, motherId, now)
  const shares = care?.id === enrollmentId ? await db.notebookShare.findMany({ where: { motherId, doulaId, enrollmentId, withdrawnAt: null }, orderBy: { grantedAt: 'asc' }, select: { planId: true, visitId: true, grantedAt: true } }) : []
  const plans = [], visits = []
  for (const { planId, visitId, grantedAt } of shares) {
    const plan = planId && await findPlan(db, motherId, { id: planId }), visit = visitId && await findVisit(db, motherId, visitId)
    if (plan) plans.push({ id: plan.id, type: plan.type, updatedAt: plan.updatedAt, since: grantedAt, answers: Object.values(plan.answers) })
    if (visit) visits.push({ id: visit.id, startsAt: visit.startsAt, timezone: visit.timezone, updatedAt: visit.updatedAt, since: grantedAt, ...visit.body })
  }
  return { firstName, plans, visits }
}
export const countShared = (db: Db, doulaId: string, enrollmentId: string) => db.notebookShare.count({ where: { doulaId, enrollmentId, withdrawnAt: null } })

/** Une feuille à imprimer : un plan ou un rendez-vous. L'adresse de la page ne contient que ce numéro. */
export async function readSheet(db: PrismaClient, userId: string, id: string) {
  const { firstName, country, timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { firstName: true, country: true, timezone: true } })
  const plan = await findPlan(db, userId, { id }), visit = plan ? null : await findVisit(db, userId, id)
  if (!plan && !visit) return null
  // Au Canada et aux États-Unis, le papier est au format Letter
  const base = { firstName, timezone, paper: ['CA', 'US'].includes(country) ? 'letter' as const : 'a4' as const }
  if (visit) return { ...base, plan: null, visit: { id, startsAt: visit.startsAt, timezone: visit.timezone, ...visit.body } }
  const content = await readPlanContent(db, plan!.type), order = new Map(content?.prompts.map(({ id: promptId }, index) => [promptId, index]))
  const rank = ({ promptId }: Answer) => order.get(promptId) ?? order.size
  return { ...base, visit: null, plan: { id, type: plan!.type, updatedAt: plan!.updatedAt, note: content?.sheetNote ?? '', answers: Object.values(plan!.answers).sort((a, b) => rank(a) - rank(b)) } }
}

const WEEK = 7 * 24 * 60 * 60_000
/** Pour son accueil : une seule idée à la fois, la plus proche. Lit des dates, jamais ce qu'elle a écrit. */
export async function suggestNotebook(db: PrismaClient, userId: string, now = new Date()) {
  if (await isPaused(db, userId)) return null
  const visit = await db.medicalVisit.findFirst({ where: { userId, startsAt: { gt: now, lte: new Date(now.getTime() + WEEK) } }, orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true, timezone: true } })
  if (visit) return { kind: 'visit' as const, id: visit.id, startsAt: visit.startsAt!, timezone: visit.timezone }
  const known = await db.plan.findMany({ where: { userId }, select: { type: true } }), has = (type: PlanKind) => known.some(plan => plan.type === type)
  const none = { id: null, startsAt: null, timezone: null }
  if (await canStart(db, userId, now)) {
    const journey = await db.journey.findUnique({ where: { userId }, select: { dueDate: true, birthDate: true } })
    // Une date prévue passée ne veut pas dire que le bébé est né : dans le doute, le plan de naissance n'est plus proposé
    const isBefore = !journey?.birthDate && (!journey?.dueDate || journey.dueDate > now)
    if (isBefore && !has('BIRTH') && await readPlanContent(db, 'BIRTH')) return { kind: 'birth' as const, ...none }
    if (!has('POSTPARTUM') && await readPlanContent(db, 'POSTPARTUM')) return { kind: 'after' as const, ...none }
    if (!known.length && !await readVisitContent(db)) return null
  }
  return { kind: 'open' as const, ...none }
}
