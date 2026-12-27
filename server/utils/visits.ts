import { randomUUID } from 'node:crypto'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { emptyVisit, ITEMS_MAX, VISITS_MAX } from '../../shared/utils/notebook'
import type { PlanKind, Reminder, ReminderHours, VisitBody, VisitQuestion } from '../../shared/utils/notebook'
import { addDays, fromLocal, getLocalDay, getLocalMinute } from '../../shared/utils/zones'
import { activeConsent } from './account'
import { findCare } from './care'
import { canStart, hasNotebook, lockNotebook } from './notebook'
import { readVisitContent } from './notebook-contents'
import { findPlan, findVisit, listVisits, writeVisit } from './notebook-store'
import type { OpenVisit } from './notebook-store'
import { isPaused } from './pause'
import { usePushSigner } from './push'

/** Rendez-vous médicaux, notés par la mère. Rien ici ne vient de sa doula ni ne va dans l'agenda de sa doula. */
type Tx = Prisma.TransactionClient
/** Jour et minute à l'horloge du lieu. Null : la date n'est pas connue. */
export type When = { day: string, minute: number } | null
const HOUR = 60 * 60_000
const toDate = (when: When, zone: string) => when ? new Date(fromLocal(when.day, when.minute, zone)) : null

/** La veille à la même heure, à l'horloge : un changement d'heure entre les deux ne décale rien. */
export function getRemindAt(startsAt: Date, hours: number, zone: string): Date {
  const time = startsAt.getTime()
  if (hours < 24) return new Date(time - hours * HOUR)
  return new Date(fromLocal(addDays(getLocalDay(time, zone), -hours / 24), getLocalMinute(time, zone), zone))
}
const NO_REMINDER = { reminder: null, reminderHours: null, remindAt: null, remindClaimedAt: null, remindedAt: null } as const

const describe = ({ id, startsAt, timezone, revision, updatedAt, reminder, reminderHours, remindAt, remindedAt, reminderStopped, body }: OpenVisit) =>
  ({ id, startsAt, timezone, day: startsAt && getLocalDay(startsAt.getTime(), timezone), minute: startsAt && getLocalMinute(startsAt.getTime(), timezone), revision, updatedAt, reminder, reminderHours: reminderHours as ReminderHours | null, remindAt, remindedAt, reminderStopped, body })
export type VisitView = ReturnType<typeof describe>

export async function readVisits(db: PrismaClient, userId: string, now = new Date()) {
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } }), content = await readVisitContent(db)
  return {
    now, timezone, accepted: await hasNotebook(db, userId), canStart: await canStart(db, userId, now), content,
    visits: (await listVisits(db, userId)).map(({ id, startsAt, timezone: zone, body }) => ({ id, startsAt, timezone: zone, kind: body.kind, place: body.place, open: body.questions.filter(({ state }) => state === 'todo').length })),
  }
}

export async function readVisit(db: PrismaClient, userId: string, id: string, now = new Date()) {
  const visit = await findVisit(db, userId, id)
  if (!visit) return null
  const care = await findCare(db, userId, now), content = await readVisitContent(db)
  const share = care && await db.notebookShare.findFirst({ where: { visitId: id, motherId: userId, doulaId: care.doulaId, enrollmentId: care.id, withdrawnAt: null }, select: { grantedAt: true } })
  const { email, pushSubscriptions } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, pushSubscriptions: { select: { id: true }, take: 1 } } })
  return {
    now, ...describe(visit), content, email, hasDevice: pushSubscriptions.length > 0, pushKey: usePushSigner()?.publicKey ?? null,
    share: { doula: care?.doula.staffStatus === 'ACTIVE' ? { id: care.doulaId, firstName: care.doula.firstName } : null, since: share?.grantedAt ?? null },
  }
}

type Refusal = { status: 'consent' | 'closed' | 'full' }
async function addVisit(tx: Tx, userId: string, body: VisitBody, when: When, now: Date): Promise<{ status: 'done', id: string } | Refusal> {
  if (!await activeConsent(tx, userId, 'NOTEBOOK')) return { status: 'consent' }
  if (!await canStart(tx, userId, now)) return { status: 'closed' }
  if (await tx.medicalVisit.count({ where: { userId } }) >= VISITS_MAX) return { status: 'full' }
  const { timezone } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } })
  return { status: 'done', id: (await writeVisit(tx, userId, null, body, { startsAt: toDate(when, timezone), timezone }, now)).id }
}
export const createVisit = (db: PrismaClient, userId: string, { kind, place, when }: { kind: string, place: string, when: When }, now = new Date()) =>
  lockNotebook(db, userId, tx => addVisit(tx, userId, { ...emptyVisit(), kind, place }, when, now))

const isSame = (visit: OpenVisit, body: VisitBody, startsAt: Date | null) => {
  const pick = ({ kind, place, questions, notes, tasks }: VisitBody) => JSON.stringify([kind, place, questions.map(({ id, text, state, answer }) => [id, text, state, answer]), notes, tasks.map(({ id, text, done }) => [id, text, done])])
  return pick(visit.body) === pick(body) && visit.startsAt?.getTime() === startsAt?.getTime()
}
export type VisitResult = { status: 'done', revision: string, reminderOff: boolean } | { status: 'conflict', current: VisitView | null } | { status: 'consent' }
/** Enregistre tout le rendez-vous. Une autre révision que celle de l'écran : rien n'est écrit, et l'écran montre les deux. */
export function saveVisit(db: PrismaClient, userId: string, { id, revision, when, body }: { id: string, revision: string, when: When, body: VisitBody }, now = new Date()): Promise<VisitResult> {
  return lockNotebook(db, userId, async (tx): Promise<VisitResult> => {
    const visit = await findVisit(tx, userId, id)
    if (!visit) return { status: 'conflict', current: null }
    if (!await activeConsent(tx, userId, 'NOTEBOOK')) return { status: 'consent' }
    const startsAt = toDate(when, visit.timezone)
    if (visit.revision !== revision) return isSame(visit, body, startsAt) ? { status: 'done', revision: visit.revision, reminderOff: false } : { status: 'conflict', current: describe(visit) }
    if (isSame(visit, body, startsAt)) return { status: 'done', revision, reminderOff: false }
    const isMoved = visit.startsAt?.getTime() !== startsAt?.getTime(), hours = visit.reminderHours
    const remindAt = isMoved && startsAt && hours ? getRemindAt(startsAt, hours, visit.timezone) : null
    // Une nouvelle date déplace le rappel. S'il serait déjà passé, il s'éteint, et l'écran le dit
    const dates = !isMoved ? {} : { startsAt, ...remindAt && remindAt > now ? { remindAt, remindClaimedAt: null, remindedAt: null } : NO_REMINDER }
    const next = await writeVisit(tx, userId, id, body, dates, now)
    return { status: 'done', revision: next.revision, reminderOff: isMoved && visit.reminder !== null && !(remindAt && remindAt > now) }
  })
}

/** Allume, change ou éteint le rappel. Éteint au départ, et après une pause. */
export function setReminder(db: PrismaClient, userId: string, { id, channel, hours }: { id: string, channel: Reminder | null, hours: ReminderHours }, now = new Date()): Promise<'done' | 'unknown' | 'paused' | 'date' | 'late'> {
  return lockNotebook(db, userId, async (tx) => {
    const visit = await findVisit(tx, userId, id)
    if (!visit) return 'unknown'
    const where = { id, userId }
    if (!channel) {
      await tx.medicalVisit.update({ where, data: { ...NO_REMINDER, reminderStopped: false } })
      return 'done'
    }
    if (await isPaused(tx, userId)) return 'paused'
    if (!visit.startsAt) return 'date'
    const remindAt = getRemindAt(visit.startsAt, hours, visit.timezone)
    if (remindAt <= now) return 'late'
    await tx.medicalVisit.update({ where, data: { reminder: channel, reminderHours: hours, remindAt, remindClaimedAt: null, remindedAt: null, reminderStopped: false } })
    return 'done'
  })
}

/** Le prochain rendez-vous : le plus proche à venir, sinon celui dont la date n'est pas connue. */
const findNext = (visits: OpenVisit[], now: Date, except?: string) => {
  const others = visits.filter(({ id }) => id !== except)
  return others.find(({ startsAt }) => startsAt && startsAt > now) ?? others.findLast(({ startsAt }) => !startsAt) ?? null
}
type Moved = { status: 'done', id: string, isNew: boolean, added: number } | { status: 'unknown' } | Refusal
async function addQuestions(tx: Tx, userId: string, texts: string[], now: Date, except?: string): Promise<Moved> {
  const next = findNext(await listVisits(tx, userId), now, except)
  const known = new Set(next?.body.questions.filter(({ state }) => state === 'todo').map(({ text }) => text)), wanted = [...new Set(texts.map(text => text.replaceAll('\u00A0', ' ')))].filter(text => !known.has(text))
  if ((next?.body.questions.length ?? 0) + wanted.length > ITEMS_MAX) return { status: 'full' }
  const questions = wanted.map((text): VisitQuestion => ({ id: randomUUID(), text, state: 'todo', answer: '' }))
  if (!next) {
    const added = await addVisit(tx, userId, { ...emptyVisit(), questions }, null, now)
    return added.status === 'done' ? { ...added, isNew: true, added: questions.length } : added
  }
  if (questions.length) await writeVisit(tx, userId, next.id, { ...next.body, questions: [...next.body.questions, ...questions] }, {}, now)
  return { status: 'done', id: next.id, isNew: false, added: questions.length }
}

/** Reporte les questions non posées qu'elle a choisies. Elles restent dans l'ancien rendez-vous, notées « reportées ». */
export function carryQuestions(db: PrismaClient, userId: string, { id, questions: ids }: { id: string, questions: string[] }, now = new Date()): Promise<Moved> {
  return lockNotebook(db, userId, async (tx) => {
    const visit = await findVisit(tx, userId, id)
    const chosen = visit?.body.questions.filter(question => question.state === 'todo' && ids.includes(question.id)) ?? []
    if (!visit || !chosen.length) return { status: 'unknown' }
    const result = await addQuestions(tx, userId, chosen.map(({ text }) => text), now, id)
    if (result.status === 'done') await writeVisit(tx, userId, id, { ...visit.body, questions: visit.body.questions.map(question => chosen.includes(question) ? { ...question, state: 'moved' as const } : question) }, {}, now)
    return result
  })
}

/** Ses réponses « à demander à mon équipe » deviennent des questions, seulement quand elle le demande. */
export function askTeam(db: PrismaClient, userId: string, { type, promptIds }: { type: PlanKind, promptIds: string[] }, now = new Date()): Promise<Moved> {
  return lockNotebook(db, userId, async (tx) => {
    const plan = await findPlan(tx, userId, { type }), chosen = Object.values(plan?.answers ?? {}).filter(({ promptId, state }) => state === 'ask' && promptIds.includes(promptId))
    if (!chosen.length) return { status: 'unknown' }
    return addQuestions(tx, userId, chosen.map(({ prompt }) => prompt), now)
  })
}
