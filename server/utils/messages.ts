import { randomUUID } from 'node:crypto'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { getBusinessHours } from '../../shared/utils/agenda'
import { EDIT_MINUTES } from '../../shared/utils/messages'
import { addDays, getLocalDay } from '../../shared/utils/zones'
import { currentCare, findCare, lockCare } from './care'
import { currentEnrollment } from './doulas'
import { checkMessageKeys, openMessage, sealMessage } from './message-crypto'
import { planMessageNotice } from './message-notices'
import { listPaused } from './pause'

type Db = PrismaClient | Prisma.TransactionClient
export const MESSAGE_PAGE = 50
const EDIT = EDIT_MINUTES * 60_000

export interface Thread { motherId: string, doulaId: string }

const ROW = { id: true, motherId: true, doulaId: true, senderId: true, sendId: true, sealed: true, keyId: true, readAt: true, editedAt: true, createdAt: true } satisfies Prisma.MessageSelect
type Row = Prisma.MessageGetPayload<{ select: typeof ROW }>

/** Ce que voit une des deux personnes. Un message lu ne se dit pas : l'écran ne promet jamais une réponse. */
function describe(row: Row, viewerId: string, now: Date) {
  const mine = row.senderId === viewerId
  return {
    id: row.id, text: openMessage(row), at: row.createdAt, mine, fromMother: row.senderId === row.motherId, edited: row.editedAt !== null,
    /** Pour ses propres messages : le navigateur reconnaît un envoi déjà arrivé, et efface son brouillon. */
    sendId: mine ? row.sendId : null,
    /** Seulement la mère, pendant quinze minutes, si sa doula ne l'a pas lu. */
    editableUntil: mine && viewerId === row.motherId && !row.readAt && row.createdAt.getTime() + EDIT > now.getTime() ? new Date(row.createdAt.getTime() + EDIT) : null,
  }
}

/** Une page de messages, du plus ancien au plus récent. `before` : le premier déjà affiché. */
export async function listMessages(db: Db, where: Prisma.MessageWhereInput, viewerId: string, before: string | undefined, now: Date) {
  const cursor = before ? await db.message.findFirst({ where: { ...where, id: before }, select: { id: true } }) : null
  if (before && !cursor) return { messages: [], hasMore: false }
  const rows = await db.message.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MESSAGE_PAGE + 1, ...cursor ? { cursor: { id: cursor.id }, skip: 1 } : {}, select: ROW })
  return { messages: rows.slice(0, MESSAGE_PAGE).reverse().map(row => describe(row, viewerId, now)), hasMore: rows.length > MESSAGE_PAGE }
}

/** Jour du retour, si la doula a bloqué la journée d'aujourd'hui. Null : elle est là. */
export async function findReturnDay(db: Db, doulaId: string, zone: string, now: Date): Promise<string | null> {
  const rows = await db.availabilityException.findMany({ where: { doulaId, kind: 'BLOCKED', startMinute: 0, endMinute: 1440 }, select: { firstDay: true, lastDay: true } })
  const ranges = rows.map(row => ({ from: row.firstDay.toISOString().slice(0, 10), to: row.lastDay.toISOString().slice(0, 10) }))
  const today = getLocalDay(now.getTime(), zone)
  let day = today
  for (let range; (range = ranges.find(({ from, to }) => from <= day && day <= to));) day = addDays(range.to, 1)
  return day === today ? null : day
}

const readReplyHours = async (db: Db) => (await db.setting.findUnique({ where: { id: 1 }, select: { replyHours: true } }))?.replyHours ?? 24

/**
 * La mère accepte-t-elle que cette doula lise ses échanges avec les autres ? Son accord vaut pour ce qui existait quand elle l'a
 * donné : un message écrit depuis à une autre doula le ferme, et la mère choisit à nouveau.
 */
async function hasShare(db: Db, { motherId, doulaId }: Thread): Promise<boolean> {
  const share = await db.messageShare.findFirst({ where: { motherId, doulaId, withdrawnAt: null }, select: { grantedAt: true } })
  return share !== null && !await db.message.count({ where: { motherId, doulaId: { not: doulaId }, OR: [{ createdAt: { gt: share.grantedAt } }, { editedAt: { gt: share.grantedAt } }] }, take: 1 })
}

/** La conversation de la mère avec sa doula actuelle, ou un ancien échange (`withDoula`), en lecture seule. */
export async function readMotherThread(db: PrismaClient, motherId: string, { withDoula, before }: { withDoula?: string, before?: string }, now = new Date()) {
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: motherId }, select: { timezone: true } })
  const care = await findCare(db, motherId, now)
  const known = await db.message.findMany({ where: { motherId }, distinct: ['doulaId'], select: { doulaId: true, doula: { select: { firstName: true } } } })
  const past = known.filter(({ doulaId }) => doulaId !== care?.doulaId).map(({ doulaId, doula }) => ({ id: doulaId, firstName: doula.firstName }))
  const old = withDoula ? past.find(({ id }) => id === withDoula) : undefined
  if (withDoula && !old) return null
  const doulaId = old?.id ?? care?.doulaId
  const isThere = care?.doula.staffStatus === 'ACTIVE'
  return {
    /** `owner` : le brouillon gardé sur l'appareil porte ce compte. Un téléphone prêté ne le montre pas à une autre. */
    now, timezone, owner: motherId, replyHours: await readReplyHours(db), past, isPast: Boolean(old),
    doula: old ? { id: old.id, firstName: old.firstName } : care && { id: care.doulaId, firstName: care.doula.firstName },
    /** `ended` : son accès est terminé. `changing` : sa doula est partie, la suivante n'est pas encore choisie. */
    writing: !care ? 'ended' as const : !isThere ? 'changing' as const : 'open' as const,
    backOn: care && isThere ? await findReturnDay(db, care.doulaId, care.doula.timezone, now) : null,
    /** Son accord pour que sa doula actuelle lise les anciens échanges. Demandé seulement s'il y en a. */
    shared: care && past.length ? await hasShare(db, { motherId, doulaId: care.doulaId }) : null,
    ...doulaId ? await listMessages(db, { motherId, doulaId }, motherId, before, now) : { messages: [], hasMore: false },
  }
}

/** La cliente de cette doula, retrouvée par son accompagnement. Celle d'une autre, ou d'avant, n'existe pas. */
export async function findClient(db: Db, doulaId: string, enrollmentId: string, now: Date): Promise<{ motherId: string, firstName: string } | null> {
  const row = await db.enrollment.findFirst({ where: { id: enrollmentId, doulaId, ...currentEnrollment(now) }, select: { userId: true, user: { select: { firstName: true } } } })
  if (!row || (await findCare(db, row.userId, now))?.doulaId !== doulaId) return null
  return { motherId: row.userId, firstName: row.user.firstName }
}

/** La même conversation, côté doula. `old` : les échanges avec les doulas précédentes, seulement si la mère l'accepte. */
export async function readDoulaThread(db: PrismaClient, doulaId: string, enrollmentId: string, { before, old }: { before?: string, old?: boolean }, now = new Date()) {
  const client = await findClient(db, doulaId, enrollmentId, now)
  if (!client) return null
  const { motherId, firstName } = client
  const shared = await hasShare(db, { motherId, doulaId })
  if (old && !shared) return null
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: doulaId }, select: { timezone: true } })
  const page = await listMessages(db, { motherId, doulaId: old ? { not: doulaId } : doulaId }, doulaId, before, now)
  const waiting = old ? null : (await listThreads(db, doulaId, now)).find(thread => thread.id === enrollmentId)
  return {
    now, timezone, owner: doulaId, firstName, ...page, waitingSince: waiting?.waitingSince ?? null, isLate: waiting?.isLate ?? false, pause: (await listPaused(db, [motherId])).get(motherId) ?? null, replyHours: await readReplyHours(db),
    hasOld: shared && await db.message.count({ where: { motherId, doulaId: { not: doulaId } }, take: 1 }) > 0,
  }
}

export type MessageResult = { status: 'done', message: ReturnType<typeof describe> } | { status: 'closed' }

/**
 * Seule façon d'écrire. L'accompagnement est verrouillé : pendant un changement de doula, le message part avant, ou est refusé.
 * Le même envoi, répété par le réseau, rend le message déjà gardé.
 */
export function sendMessage(db: PrismaClient, { motherId, doulaId }: Thread, senderId: string, { sendId, text, appointmentId = null }: { sendId: string, text: string, appointmentId?: string | null }, now = new Date()): Promise<MessageResult> {
  return db.$transaction(async (tx) => {
    if (!await lockCare(tx, doulaId, motherId, now)) return { status: 'closed' as const }
    if (!await tx.user.count({ where: { id: doulaId, staffStatus: 'ACTIVE' } })) return { status: 'closed' as const }
    // Un résumé : seulement après un rendez-vous de cette mère avec cette doula
    if (appointmentId && !await tx.appointment.count({ where: { id: appointmentId, startsAt: { lte: now }, status: { not: 'CANCELLED' }, enrollment: { userId: motherId, doulaId } } })) return { status: 'closed' as const }
    await checkMessageKeys(tx)
    const id = randomUUID()
    const { count } = await tx.message.createMany({ data: [{ id, motherId, doulaId, senderId, sendId, appointmentId, ...sealMessage(text, { id, motherId, doulaId }), createdAt: now }], skipDuplicates: true })
    const row = await tx.message.findFirst({ where: { senderId, sendId, motherId, doulaId }, select: ROW })
    if (!row) return { status: 'closed' as const }
    if (count) await planMessageNotice(tx, senderId === motherId ? doulaId : motherId, now)
    return { status: 'done' as const, message: describe(row, senderId, now) }
  })
}

/** Corrige un message. Lu, trop ancien, ou plus à sa doula actuelle : `late`. La base décide en une seule opération. */
export async function editMessage(db: PrismaClient, motherId: string, id: string, text: string, now = new Date()): Promise<'done' | 'late' | 'unknown'> {
  const row = await db.message.findFirst({ where: { id, motherId, senderId: motherId }, select: { doulaId: true } })
  if (!row) return 'unknown'
  return db.$transaction(async (tx) => {
    if (!await lockCare(tx, row.doulaId, motherId, now)) return 'late'
    await checkMessageKeys(tx)
    const { count } = await tx.message.updateMany({
      where: { id, senderId: motherId, readAt: null, createdAt: { gt: new Date(now.getTime() - EDIT) } },
      data: { ...sealMessage(text, { id, motherId, doulaId: row.doulaId }), editedAt: now },
    })
    return count ? 'done' : 'late'
  })
}

/** Lus jusqu'à `asOf`, l'heure de la page affichée. Un message arrivé ou corrigé depuis reste non lu. */
export async function markRead(db: PrismaClient, { motherId, doulaId }: Thread, readerId: string, asOf: Date, now = new Date()): Promise<void> {
  const until = new Date(Math.min(asOf.getTime(), now.getTime()))
  await db.message.updateMany({
    where: { motherId, doulaId, senderId: { not: readerId }, readAt: null, createdAt: { lte: until }, OR: [{ editedAt: null }, { editedAt: { lte: until } }] },
    data: { readAt: now },
  })
}

/** « Pas besoin de réponse » : ce qui était affiché n'attend plus. */
export async function settleThread(db: PrismaClient, { motherId, doulaId }: Thread, asOf: Date, now = new Date()): Promise<void> {
  const settledAt = new Date(Math.min(asOf.getTime(), now.getTime()))
  await markRead(db, { motherId, doulaId }, doulaId, settledAt, now)
  await db.conversation.upsert({ where: { motherId_doulaId: { motherId, doulaId } }, create: { motherId, doulaId, settledAt }, update: { settledAt } })
}

/**
 * Les conversations d'une doula, la plus longue attente d'abord. Une mère attend depuis son premier message sans réponse. Un
 * message arrivé pendant que la doula écrivait, donc pas encore lu, attend toujours.
 */
export async function listThreads(db: PrismaClient, doulaId: string, now = new Date()) {
  const rows = await db.$queryRaw<{ id: string, first_name: string, cohort: string | null, since: Date | null, waiting: number, last_at: Date | null }[]>`
    SELECT c.enrollment_id AS id, u.first_name, g.name AS cohort, w.since, w.waiting, l.last_at
    FROM (${currentCare(now)}) c JOIN users u ON u.id = c.mother_id JOIN enrollments e ON e.id = c.enrollment_id LEFT JOIN cohorts g ON g.id = e.cohort_id
    LEFT JOIN conversations v ON v.mother_id = c.mother_id AND v.doula_id = c.doula_id
    CROSS JOIN LATERAL (SELECT max(m.created_at) AS last_at, max(m.created_at) FILTER (WHERE m.sender_id = c.doula_id) AS replied FROM messages m WHERE m.mother_id = c.mother_id AND m.doula_id = c.doula_id) l
    CROSS JOIN LATERAL (SELECT min(m.created_at) AS since, count(*)::int AS waiting FROM messages m WHERE m.mother_id = c.mother_id AND m.doula_id = c.doula_id AND m.sender_id = c.mother_id
      AND (m.read_at IS NULL OR m.created_at > GREATEST(l.replied, v.settled_at, '-infinity'::timestamptz))) w
    WHERE c.doula_id = ${doulaId}::uuid ORDER BY w.since ASC NULLS LAST, l.last_at DESC NULLS LAST, u.first_name, c.enrollment_id`
  const { timezone } = await db.user.findUniqueOrThrow({ where: { id: doulaId }, select: { timezone: true } })
  const replyHours = await readReplyHours(db)
  return rows.map(({ id, first_name, cohort, since, waiting, last_at }) => ({
    id, firstName: first_name, cohort, waiting, waitingSince: since, lastAt: last_at,
    isLate: since !== null && getBusinessHours(since.getTime(), now.getTime(), timezone) >= replyHours,
  }))
}

/** Nombre de messages non lus de sa doula actuelle, pour l'accueil de la mère. */
export async function countUnread(db: Db, motherId: string, now: Date): Promise<number> {
  const care = await findCare(db, motherId, now)
  return care ? db.message.count({ where: { motherId, doulaId: care.doulaId, senderId: care.doulaId, readAt: null } }) : 0
}

/** Son choix, pour sa doula actuelle seulement. `doulaId` : celle affichée au moment de choisir. Retiré, tout se referme aussitôt. */
export function shareOldMessages(db: PrismaClient, motherId: string, doulaId: string, on: boolean, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    if (!await lockCare(tx, doulaId, motherId, now)) return false
    // Un accord qui couvre déjà tout reste tel quel. Un accord dépassé se ferme, et un nouveau commence
    if (on && await hasShare(tx, { motherId, doulaId })) return true
    await tx.messageShare.updateMany({ where: { motherId, doulaId, withdrawnAt: null }, data: { withdrawnAt: now } })
    if (on) await tx.messageShare.createMany({ data: [{ motherId, doulaId, grantedAt: now }], skipDuplicates: true })
    return true
  })
}
