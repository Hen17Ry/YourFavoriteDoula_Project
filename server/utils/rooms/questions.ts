import { randomUUID } from 'node:crypto'
import type { CallQuestion, Prisma, PrismaClient } from '../../../prisma/generated/client'
import { CONSENT_VERSIONS } from '../../../shared/utils/consents'
import { CALL_QUESTIONS_MAX } from '../../../shared/utils/rooms'
import { activeConsent } from '../account'
import { checkMessageKeys, openNote, sealNote } from '../message-crypto'
import { lockNotebook } from '../notebook'
import { findMeeting, toSubject } from './seats'

/**
 * Les questions qu'une mère prépare pour un appel. Chiffrées comme son carnet, avec le même accord. Sa doula les lit seulement si la
 * mère les a partagées, une par une, et jamais ne les change.
 */
type Db = PrismaClient | Prisma.TransactionClient
const open = ({ id, userId, sealed, keyId, sharedAt, doneAt }: CallQuestion) =>
  ({ id, text: openNote<{ text: string }>({ table: 'question', id, userId, sealed, keyId }).text, isShared: sharedAt !== null, isDone: doneAt !== null })
export type Question = ReturnType<typeof open>

/** Le texte de l'accord a changé avec les questions : un accord donné sur l'ancien texte ne les couvre pas. */
export const acceptsQuestions = async (db: Db, userId: string) =>
  await db.consent.findFirst({ where: { userId, type: 'NOTEBOOK', withdrawnAt: null, textVersion: CONSENT_VERSIONS.NOTEBOOK }, select: { id: true } }) !== null

export const listQuestions = async (db: Db, userId: string, subject: ReturnType<typeof toSubject>) =>
  (await db.callQuestion.findMany({ where: { userId, ...subject }, orderBy: { createdAt: 'asc' } })).map(open)

/** Ce que la doula lit : les questions partagées des mères attendues, avec leur prénom. Accord retiré : plus rien. */
export async function listSharedQuestions(db: Db, mothers: { id: string, firstName: string }[], subject: ReturnType<typeof toSubject>) {
  const rows = await db.callQuestion.findMany({ where: { userId: { in: mothers.map(({ id }) => id) }, sharedAt: { not: null }, ...subject }, orderBy: { createdAt: 'asc' } })
  const names = new Map(mothers.map(({ id, firstName }) => [id, firstName]))
  const withdrawn = new Set<string>()
  for (const userId of new Set(rows.map(({ userId }) => userId))) if (!await activeConsent(db as Prisma.TransactionClient, userId, 'NOTEBOOK')) withdrawn.add(userId)
  return rows.filter(({ userId }) => !withdrawn.has(userId)).map(row => ({ ...open(row), firstName: names.get(row.userId)! }))
}

export type AddResult = { status: 'done', question: Question } | { status: 'unknown' | 'consent' | 'full' | 'over' }
export function addQuestion(db: PrismaClient, userId: string, { id: meetingId, text, isShared }: { id: string, text: string, isShared: boolean }, now = new Date()): Promise<AddResult> {
  return lockNotebook(db, userId, async (tx): Promise<AddResult> => {
    const meeting = await findMeeting(tx, { userId, role: 'MOTHER' }, meetingId, now)
    if (!meeting) return { status: 'unknown' }
    if (meeting.isCancelled || meeting.endsAt <= now) return { status: 'over' }
    if (!await acceptsQuestions(tx, userId)) return { status: 'consent' }
    const subject = toSubject(meeting)
    if (await tx.callQuestion.count({ where: { userId, ...subject } }) >= CALL_QUESTIONS_MAX) return { status: 'full' }
    await checkMessageKeys(tx)
    const id = randomUUID()
    const row = await tx.callQuestion.create({ data: { id, userId, ...subject, ...sealNote({ text }, { table: 'question', id, userId }), sharedAt: isShared ? now : null, createdAt: now } })
    return { status: 'done', question: open(row) }
  })
}
/** Partager, reprendre, cocher : ses questions à elle seulement. */
export const changeQuestion = async (db: PrismaClient, userId: string, id: string, { isShared, isDone }: { isShared?: boolean, isDone?: boolean }, now = new Date()): Promise<boolean> =>
  (await db.callQuestion.updateMany({ where: { id, userId }, data: { ...isShared === undefined ? {} : { sharedAt: isShared ? now : null }, ...isDone === undefined ? {} : { doneAt: isDone ? now : null } } })).count > 0
export const removeQuestion = async (db: PrismaClient, userId: string, id: string): Promise<boolean> =>
  (await db.callQuestion.deleteMany({ where: { id, userId } })).count > 0
