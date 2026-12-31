import { randomUUID } from 'node:crypto'
import type { MedicalVisit, Plan, Prisma, PrismaClient } from '../../prisma/generated/client'
import type { Answer, PlanKind, VisitBody } from '../../shared/utils/notebook'
import { checkMessageKeys, openNote, sealNote } from './message-crypto'

/**
 * Seul endroit qui chiffre et ouvre « Mon carnet ». Chaque fonction reçoit la mère et la met dans la requête : ce qui est à une
 * autre répond comme ce qui n'existe pas. L'administrateur n'a aucune route jusqu'ici.
 */
export type Db = PrismaClient | Prisma.TransactionClient
export type Answers = Record<string, Answer>
interface PlanBody { answers: Answers }

const openPlan = ({ id, userId, type, sealed, keyId, updatedAt }: Plan) => ({ id, type, updatedAt, answers: openNote<PlanBody>({ table: 'plan', id, userId, sealed, keyId }).answers })
export type OpenPlan = ReturnType<typeof openPlan>
export async function findPlan(db: Db, userId: string, by: { type: PlanKind } | { id: string }): Promise<OpenPlan | null> {
  const row = await db.plan.findFirst({ where: { userId, ...by } })
  return row && openPlan(row)
}
export const listPlans = async (db: Db, userId: string) => (await db.plan.findMany({ where: { userId }, orderBy: { type: 'asc' } })).map(openPlan)

/** Crée ou remplace. À appeler avec le compte verrouillé. */
export async function writePlan(tx: Prisma.TransactionClient, userId: string, type: PlanKind, known: string | null, answers: Answers, now: Date): Promise<string> {
  await checkMessageKeys(tx)
  const id = known ?? randomUUID(), data = { ...sealNote({ answers } satisfies PlanBody, { table: 'plan', id, userId }), updatedAt: now }
  if (known) await tx.plan.update({ where: { id, userId }, data })
  else await tx.plan.create({ data: { id, userId, type, ...data } })
  return id
}

const openVisit = ({ sealed, keyId, id, userId, ...row }: MedicalVisit) => ({ id, ...row, body: openNote<VisitBody>({ table: 'visit', id, userId, sealed, keyId }) })
export type OpenVisit = ReturnType<typeof openVisit>
export async function findVisit(db: Db, userId: string, id: string): Promise<OpenVisit | null> {
  const row = await db.medicalVisit.findFirst({ where: { id, userId } })
  return row && openVisit(row)
}
export const listVisits = async (db: Db, userId: string) => (await db.medicalVisit.findMany({ where: { userId }, orderBy: [{ startsAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }] })).map(openVisit)

/** Les questions préparées pour ses appels, toutes ensemble : pour son export. */
export const listCallQuestions = async (db: Db, userId: string) => (await db.callQuestion.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }))
  .map(({ id, sealed, keyId, sharedAt, doneAt, createdAt }) => ({ text: openNote<{ text: string }>({ table: 'question', id, userId, sealed, keyId }).text, sharedAt, doneAt, createdAt }))

type Dates = Pick<Prisma.MedicalVisitUncheckedUpdateInput, 'startsAt' | 'reminder' | 'reminderHours' | 'remindAt' | 'remindClaimedAt' | 'remindedAt' | 'reminderStopped'>
/** Crée ou remplace, avec une nouvelle révision. À appeler avec le compte verrouillé. */
export async function writeVisit(tx: Prisma.TransactionClient, userId: string, known: string | null, body: VisitBody, more: Dates & { startsAt?: Date | null, timezone?: string }, now: Date): Promise<{ id: string, revision: string }> {
  await checkMessageKeys(tx)
  const id = known ?? randomUUID(), revision = randomUUID()
  const data = { ...sealNote(body, { table: 'visit', id, userId }), revision, updatedAt: now }
  if (known) await tx.medicalVisit.update({ where: { id, userId }, data: { ...more, ...data } })
  else await tx.medicalVisit.create({ data: { id, userId, startsAt: more.startsAt, timezone: more.timezone!, ...data } })
  return { id, revision }
}
