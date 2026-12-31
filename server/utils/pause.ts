import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import { NOTICE_DAYS } from '../../shared/utils/sales'
import { planAccountNotices } from './account-notices'
import { findCare } from './care'
import { SENDS } from './may-send'
import type { SendType } from './may-send'
import { lockSale } from './sale-journal'
import { logSecurity } from './security-log'

type Db = PrismaClient | Prisma.TransactionClient
const DAY = 24 * 60 * 60_000
/** Un serveur chargé fait attendre, il ne refuse pas une pause. */
const PATIENT = { maxWait: 10_000, timeout: 15_000 }

/** À mettre dans chaque requête qui cherche un prélèvement ou une relance. */
export const NOT_PAUSED = { OR: [{ journey: { is: null } }, { journey: { is: { pausedAt: null } } }] } satisfies Prisma.UserWhereInput
export const isPaused = async (db: Db, userId: string | null) => userId !== null && await db.journey.count({ where: { userId, pausedAt: { not: null } } }) > 0

/** L'état de la mère, pour elle-même. */
export async function readPause(db: Db, userId: string) {
  const row = await db.journey.findUnique({ where: { userId }, select: { pausedAt: true, contactWanted: true } })
  return row?.pausedAt ? { contact: row.contactWanted } : null
}

/** Parmi ces mères, celles en pause, et si leur doula peut leur écrire. Ni date, ni raison. */
export async function listPaused(db: Db, userIds: string[]): Promise<Map<string, { contact: boolean }>> {
  const rows = await db.journey.findMany({ where: { userId: { in: userIds }, pausedAt: { not: null } }, select: { userId: true, contactWanted: true } })
  return new Map(rows.map(row => [row.userId, { contact: row.contactWanted }]))
}

/** Les mêmes types que la règle : un nouveau type d'envoi est rangé tout seul du bon côté. */
const kindsOf = <K extends string>(family: string, isDropped: (rule: string) => boolean) =>
  (Object.keys(SENDS) as SendType[]).filter(type => type.startsWith(`${family}:`) && isDropped(SENDS[type].pause)).map(type => type.slice(family.length + 1) as K)

/** Annule ce qui attend et dont l'heure est venue. Une pause ou une reprise ne laisse aucun message en retard derrière elle. */
async function dropWaiting(tx: Prisma.TransactionClient, userId: string, email: string, now: Date, contact: boolean): Promise<void> {
  const isDropped = (rule: string) => rule === 'stop' || (rule === 'contact' && !contact)
  const waiting = { sentAt: null, cancelledAt: null }, data = { cancelledAt: now }
  await tx.accountNotice.updateMany({ where: { ...waiting, userId, kind: { in: kindsOf('account', isDropped) } }, data })
  // Les rappels qu'elle avait demandés s'éteignent. Elle rallume ceux qu'elle veut, un par un, après la reprise
  await tx.medicalVisit.updateMany({ where: { userId, reminder: { not: null }, remindClaimedAt: null }, data: { reminder: null, reminderHours: null, remindAt: null, reminderStopped: true } })
  await tx.agendaNotice.updateMany({ where: { ...waiting, userId, appointmentId: { not: null }, kind: { in: kindsOf('appointment', isDropped) } }, data })
  await tx.agendaNotice.updateMany({ where: { ...waiting, userId, sessionId: { not: null }, kind: { in: kindsOf('session', isDropped) } }, data })
  await tx.saleNotice.updateMany({ where: { ...waiting, kind: { in: kindsOf('sale', isDropped) }, OR: [{ order: { userId } }, { proposal: { call: { OR: [{ userId }, { email, userId: null }] } } }] }, data })
  await tx.callNotice.updateMany({ where: { ...waiting, party: 'GUEST', sendAt: { lte: now }, kind: { in: kindsOf('call', isDropped) }, call: { OR: [{ userId }, { email, userId: null }] } }, data: { ...data, note: null } })
}

const lockMother = async (tx: Prisma.TransactionClient, userId: string) => {
  await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`
  return tx.user.findFirstOrThrow({ where: { id: userId, role: 'MOTHER' }, select: { email: true, journey: true } })
}

/**
 * Met tout en pause, tout de suite. Aucune raison n'est demandée, gardée ni transmise. Appelée une seconde fois, elle change
 * seulement le choix d'être contactée. Rien n'est écrit dans le journal de sécurité, ni dans celui des ventes.
 */
export async function pauseJourney(db: PrismaClient, userId: string, contact: boolean, now = new Date()): Promise<void> {
  // D'abord l'essentiel, le plus court possible : dès cette ligne écrite, maySend() refuse tout
  const email = await db.$transaction(async (tx) => {
    const { email, journey } = await lockMother(tx, userId)
    const data = { pausedAt: journey?.pausedAt ?? now, contactWanted: contact }
    // Une nouvelle pause se compte depuis son début
    if (!journey?.pausedAt) Object.assign(data, { extendedAt: null })
    await tx.journey.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    await tx.pushSubscription.deleteMany({ where: { userId } })
    // Sa doula l'apprend une fois : ni qui, ni pourquoi, dans l'e-mail
    const care = journey?.pausedAt ? null : await findCare(tx, userId, now)
    if (care) await planAccountNotices(tx, 'CLIENT_PAUSED', [care.doulaId], null, now)
    return email
  }, PATIENT)
  // Puis le ménage. S'il échoue, rien ne part quand même, et la reprise le refait : la pause, elle, est faite.
  await db.$transaction(tx => dropWaiting(tx, userId, email, now, contact), PATIENT).catch(() => logSecurity('email_failed', { reason: 'cleanup' }))
}

/**
 * Seulement par elle. Ses dates sont effacées : elle les redonne si elle veut. Rien de ce qui datait d'avant ne part, et
 * les prélèvements reprennent plus tard, chacun annoncé à nouveau. Règle « À VALIDER par un juriste ».
 */
export function resumeJourney(db: PrismaClient, userId: string, now = new Date()): Promise<{ accessEnds: Date | null }> {
  return db.$transaction(async (tx) => {
    const { email, journey } = await lockMother(tx, userId)
    if (!journey?.pausedAt) return { accessEnds: null }
    await extendAccess(tx, userId, journey, now)
    await dropWaiting(tx, userId, email, now, journey.contactWanted)
    const length = now.getTime() - journey.pausedAt.getTime()
    const isRare = length >= DAY && (!journey.resumedAt || journey.resumedAt < new Date(now.getTime() - 30 * DAY))
    await restartPayments(tx, userId, length, isRare, now)
    await tx.weeklyMessageDelivery.deleteMany({ where: { userId } })
    await tx.journey.update({ where: { userId }, data: { pausedAt: null, contactWanted: true, resumedAt: now, dueDate: null, birthDate: null } })
    return { accessEnds: (await findCare(tx, userId, now))?.endsAt ?? null }
  }, PATIENT)
}

/**
 * La pause ne prend rien à ce qu'elle a acheté : chaque accès encore ouvert au début de la pause recule de sa durée exacte. Un
 * accès acheté pendant la pause ne gagne que le temps depuis l'achat. Le temps déjà ajouté est noté : deux passages, deux
 * morceaux, une seule durée.
 */
async function extendAccess(tx: Prisma.TransactionClient, userId: string, { pausedAt, extendedAt }: { pausedAt: Date | null, extendedAt: Date | null }, now: Date): Promise<void> {
  const from = extendedAt ?? pausedAt
  if (!from || from >= now) return
  for (const { id, endsAt, createdAt } of await tx.enrollment.findMany({ where: { userId, status: { not: 'ENDED' }, endsAt: { gt: from } }, select: { id: true, endsAt: true, createdAt: true } })) {
    const length = now.getTime() - Math.max(from.getTime(), createdAt.getTime())
    if (length > 0) await tx.enrollment.update({ where: { id }, data: { endsAt: new Date(endsAt.getTime() + length) } })
  }
  await tx.journey.update({ where: { userId }, data: { extendedAt: now } })
}

/** Pendant une longue pause, l'accès avance avec elle : il ne finit pas avant la reprise, et sa doula reste sa doula. */
export async function extendPausedAccess(db: PrismaClient, now = new Date()): Promise<void> {
  const DAYS_BEFORE = 2 * DAY
  const rows = await db.journey.findMany({ where: { pausedAt: { not: null }, user: { enrollments: { some: { status: { not: 'ENDED' }, endsAt: { lt: new Date(now.getTime() + DAYS_BEFORE) } } } } }, select: { userId: true } })
  for (const { userId } of rows) {
    await db.$transaction(async (tx) => {
      const { journey } = await lockMother(tx, userId)
      if (journey?.pausedAt) await extendAccess(tx, userId, journey, now)
    }, PATIENT)
  }
}

/**
 * Chaque échéance recule de la durée de la pause. Une vraie pause, la première depuis un mois, laisse en plus le temps d'une nouvelle
 * annonce et remet les rappels à zéro. Trop courte ou répétée, elle ne donne que sa durée exacte : sinon, une pause avant chaque
 * échéance suffirait à ne jamais payer. Règle « À VALIDER par un juriste ».
 */
async function restartPayments(tx: Prisma.TransactionClient, userId: string, length: number, isRare: boolean, now: Date): Promise<void> {
  for (const { id: orderId, proposalId } of await tx.order.findMany({ where: { userId, status: 'PARTIALLY_PAID' }, orderBy: { id: 'asc' }, select: { id: true, proposalId: true } })) {
    await lockSale(tx, { proposalId, orderId })
    await (isRare ? delayInstallments(tx, orderId, length, now) : shiftInstallments(tx, orderId, length))
  }
}

/** La durée exacte, rien de plus. Une annonce ou un rappel déjà envoyé reste valable ; coupé par la pause, il repart. */
async function shiftInstallments(tx: Prisma.TransactionClient, orderId: string, length: number): Promise<void> {
  for (const { id, status, dueAt, failedAt } of await tx.payment.findMany({ where: { orderId, status: { in: ['PENDING', 'FAILED'] } }, select: { id: true, status: true, dueAt: true, failedAt: true } })) {
    await tx.payment.update({ where: { id }, data: status === 'PENDING' ? { dueAt: new Date(dueAt.getTime() + length) } : { failedAt: new Date(failedAt!.getTime() + length) } })
  }
  await tx.saleNotice.deleteMany({ where: { orderId, sentAt: null, kind: { in: ['INSTALLMENT_SOON', 'REMINDER_ONE', 'REMINDER_TWO'] } } })
}

/** Les échéances d'une vente reculent ensemble, après une pause ou une contestation : jamais deux débits d'un coup, jamais sans annonce. */
export async function delayInstallments(tx: Prisma.TransactionClient, orderId: string, length: number, now: Date): Promise<void> {
  const pending = await tx.payment.findMany({ where: { orderId, status: 'PENDING' }, orderBy: { installmentNumber: 'asc' }, select: { id: true, dueAt: true } })
  const earliest = now.getTime() + (NOTICE_DAYS + 4) * DAY
  const shift = Math.max(length, pending.length ? earliest - pending[0]!.dueAt.getTime() : 0)
  for (const { id, dueAt } of pending) await tx.payment.update({ where: { id }, data: { dueAt: new Date(dueAt.getTime() + shift) } })
  // L'annonce d'avant la pause ne vaut plus : il en faut une autre avant tout prélèvement
  await tx.saleNotice.deleteMany({ where: { orderId, kind: 'INSTALLMENT_SOON', payment: { status: 'PENDING' } } })
  // Un retard d'avant la pause repart de zéro : à nouveau tous les jours et tous les rappels avant une suspension
  await tx.payment.updateMany({ where: { orderId, status: 'FAILED' }, data: { failedAt: now } })
  await tx.saleNotice.deleteMany({ where: { orderId, kind: { in: ['REMINDER_ONE', 'REMINDER_TWO'] }, payment: { status: 'FAILED' } } })
}
