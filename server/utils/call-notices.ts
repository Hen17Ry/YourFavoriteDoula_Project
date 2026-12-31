import type { CallNoticeKind, CallParty, DiscoveryCall, DiscoveryCallStatus, Prisma, PrismaClient } from '../../prisma/generated/client'
import type { Lead } from '../../shared/utils/calls'
import { buildCallMail } from './call-mails'
import type { SealedMail } from './mail'
import { maySend, seal } from './may-send'
import { logSecurity } from './security-log'
import { readSettings } from './settings'
import type { WeeklySenders } from './weekly'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const REMINDERS: CallNoticeKind[] = ['DAY_BEFORE', 'HOUR_BEFORE', 'SOON']
/** Un rappel si près de la confirmation n'apprend rien. Celui du téléphone, lui, sert toujours. */
export const REMINDER_GAP = 30 * MINUTE
/** La doula a pu se tromper de bouton : ces deux messages attendent un peu avant de partir. */
export const SECOND_THOUGHTS = 10 * MINUTE
/** Noté des jours plus tard, un mot sur une absence ne sert plus à rien. */
export const MISSED_UNTIL = 3 * DAY
/** Un message pris par un processus qui s'est arrêté peut repartir après ce temps. Jamais un rappel. */
const STALE = 5 * MINUTE

type Call = Pick<DiscoveryCall, 'id' | 'startsAt' | 'doulaId'>

/** Un appel annulé ou déplacé : plus aucun ancien message ne part. Sauf « cet appel n'est plus à toi », qui reste vrai. */
const dropPending = (tx: Prisma.TransactionClient, callId: string, now: Date) =>
  tx.callNotice.updateMany({ where: { callId, sentAt: null, cancelledAt: null, kind: { not: 'HANDED_OVER' } }, data: { cancelledAt: now, note: null, lead: null } })

/** Les trois rappels, aux délais choisis dans « E-mails et rappels ». Un rappel déjà en retard ne sert à rien : la confirmation vient de partir. */
async function getReminders(tx: Prisma.TransactionClient, base: { callId: string, party: CallParty, doulaId: string | null, forStart: Date }[], start: number, now: Date): Promise<Prisma.CallNoticeCreateManyInput[]> {
  const { firstReminderHours, lastReminderMinutes, pushReminderMinutes } = await readSettings(tx)
  const first = start - firstReminderHours * HOUR, last = start - lastReminderMinutes * MINUTE, push = start - pushReminderMinutes * MINUTE
  return [
    ...first > now.getTime() + REMINDER_GAP ? base.map(item => ({ ...item, kind: 'DAY_BEFORE' as const, sendAt: new Date(first), expiresAt: new Date(last) })) : [],
    ...last > now.getTime() + REMINDER_GAP ? base.map(item => ({ ...item, kind: 'HOUR_BEFORE' as const, sendAt: new Date(last), expiresAt: new Date(start) })) : [],
    ...push > now.getTime() ? base.map(item => ({ ...item, kind: 'SOON' as const, sendAt: new Date(push), expiresAt: new Date(start) })) : [],
  ]
}
const addressTo = (call: Call, party: CallParty) => ({ callId: call.id, party, doulaId: party === 'DOULA' ? call.doulaId : null, forStart: call.startsAt })
const soon = (start: number, now: Date) => new Date(Math.min(start, now.getTime() + DAY))

/**
 * Écrit les messages à envoyer, dans la même transaction que l'appel : soit les deux existent, soit aucun.
 * Le processus d'envoi (worker/) les lit ensuite ici, et jamais dans Redis.
 */
export async function planNotices(tx: Prisma.TransactionClient, call: Call, kind: CallNoticeKind, parties: CallParty[], now: Date, note?: string): Promise<void> {
  await dropPending(tx, call.id, now)
  const start = call.startsAt.getTime()
  const base = parties.map(party => addressTo(call, party))
  const planned: Prisma.CallNoticeCreateManyInput[] = base.map(item => ({ ...item, kind, sendAt: now, expiresAt: kind === 'CANCELLED' ? new Date(now.getTime() + DAY) : soon(start, now), note }))
  if (kind === 'BOOKED' || kind === 'MOVED') planned.push(...await getReminders(tx, base, start, now))
  // Un appel remis à une heure dont le rappel est déjà parti : l'index unique garde un seul rappel
  await tx.callNotice.createMany({ data: planned, skipDuplicates: true })
}

/** Elle n'était pas là : un mot sans reproche, avec de quoi reprendre rendez-vous. */
export async function planMissed(tx: Prisma.TransactionClient, call: Call, now: Date): Promise<void> {
  if (now.getTime() - call.startsAt.getTime() > MISSED_UNTIL) return
  await tx.callNotice.createMany({ data: [{ ...addressTo(call, 'GUEST'), kind: 'MISSED', sendAt: new Date(now.getTime() + SECOND_THOUGHTS), expiresAt: new Date(now.getTime() + DAY) }], skipDuplicates: true })
}

/** Le mot de la doula après l'appel. Il attend dix minutes : d'ici là, elle peut encore changer d'avis. */
export async function planFollowUp(tx: Prisma.TransactionClient, call: Call, { note, lead }: { note: string, lead: Lead | null }, now: Date): Promise<void> {
  await tx.callNotice.createMany({ data: [{ ...addressTo(call, 'GUEST'), kind: 'FOLLOW_UP', note, lead, sendAt: new Date(now.getTime() + SECOND_THOUGHTS), expiresAt: new Date(now.getTime() + 2 * DAY) }], skipDuplicates: true })
}
export const dropFollowUp = (tx: Prisma.TransactionClient, callId: string, now: Date) =>
  tx.callNotice.updateMany({ where: { callId, kind: 'FOLLOW_UP', sentAt: null, cancelledAt: null }, data: { cancelledAt: now, note: null, lead: null } })

/** L'appel change de doula : la mère, la nouvelle doula et l'ancienne reçoivent chacune leur message. */
export async function planHandover(tx: Prisma.TransactionClient, previous: Call, moved: Call, now: Date): Promise<void> {
  await dropPending(tx, moved.id, now)
  const start = moved.startsAt.getTime()
  const guest = addressTo(moved, 'GUEST'), next = addressTo(moved, 'DOULA')
  const sameTime = previous.startsAt.getTime() === start
  await tx.callNotice.createMany({
    data: [
      { ...guest, kind: sameTime ? 'REASSIGNED' : 'MOVED', sendAt: now, expiresAt: soon(start, now) },
      { ...next, kind: 'BOOKED', sendAt: now, expiresAt: soon(start, now) },
      { ...addressTo(previous, 'DOULA'), kind: 'HANDED_OVER', sendAt: now, expiresAt: new Date(now.getTime() + DAY) },
      ...await getReminders(tx, [guest, next], start, now),
    ],
    skipDuplicates: true,
  })
}

/**
 * La personne a changé d'adresse : la nouvelle reçoit une confirmation. Un appel pris exprès avec une autre adresse ne change pas. Les rappels, eux, lisent l'adresse au moment de partir.
 */
export async function moveCallsToEmail(tx: Prisma.TransactionClient, userId: string, previous: string, email: string, now = new Date()): Promise<void> {
  const calls = await tx.discoveryCall.findMany({ where: { userId, email: previous, status: 'BOOKED', startsAt: { gt: now } } })
  for (const { id, startsAt } of calls) {
    await tx.discoveryCall.update({ where: { id }, data: { email } })
    await tx.callNotice.create({ data: { callId: id, kind: 'BOOKED', party: 'GUEST', forStart: startsAt, sendAt: now, expiresAt: new Date(Math.min(startsAt.getTime(), now.getTime() + DAY)) } })
  }
}

const isWaiting = (now: Date) => ({
  sentAt: null, cancelledAt: null, expiresAt: { gt: now },
  OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - STALE) }, kind: { notIn: REMINDERS }, tries: { lt: 2 } }],
})

/** Messages à confier à la file : ceux des dix prochaines minutes, et ceux qui n'ont pas pu partir. */
export const findDueNotices = (db: PrismaClient, now: Date, ahead = 10 * MINUTE) => db.callNotice.findMany({
  where: { ...isWaiting(now), sendAt: { lte: new Date(now.getTime() + ahead) } },
  orderBy: { sendAt: 'asc' }, take: 500, select: { id: true, sendAt: true },
})

const DOULA = { email: true, firstName: true, timezone: true, staffStatus: true } as const
/** L'état de l'appel que chaque message annonce. */
const STATUS: Partial<Record<CallNoticeKind, DiscoveryCallStatus>> = { CANCELLED: 'CANCELLED', MISSED: 'NO_SHOW', FOLLOW_UP: 'COMPLETED' }

/** Refus définitif, par exemple une adresse qui n'existe pas : réessayer ne servirait à rien. */
export const isRefused = (error: unknown) => Number((error as { responseCode?: unknown } | null)?.responseCode) >= 500

/** Le serveur d'e-mail a-t-il refusé avant de recevoir le message ? Sinon, il est peut-être déjà parti. */
export function isSurelyNotSent(error: unknown): boolean {
  const { responseCode, code, syscall, timeoutType } = (error ?? {}) as { responseCode?: unknown, code?: unknown, syscall?: unknown, timeoutType?: unknown }
  return typeof responseCode === 'number' || syscall === 'connect' || ['EDNS', 'EAUTH', 'ETLS', 'EENVELOPE'].includes(String(code))
    || (typeof timeoutType === 'string' && timeoutType !== 'SOCKET_TIMEOUT')
}

/**
 * Envoie un message, une seule fois. La base est relue ici : une annulation arrivée entre-temps l'arrête.
 * Lève une erreur sans détail si un nouvel essai est utile.
 */
export async function deliverNotice(db: PrismaClient, id: string, send: (mail: SealedMail) => Promise<void>, siteUrl: string, now = new Date(), push: WeeklySenders['push'] = async () => false): Promise<'sent' | 'skipped'> {
  const claimedAt = now
  const { count } = await db.callNotice.updateMany({ where: { id, ...isWaiting(now), sendAt: { lte: new Date(now.getTime() + 1000) } }, data: { claimedAt, tries: { increment: 1 } } })
  if (!count) return 'skipped'

  const { call, ...notice } = await db.callNotice.findUniqueOrThrow({
    where: { id },
    include: { doula: { select: DOULA }, call: { include: { doula: { select: DOULA } } } },
  })
  const { doula: reader } = notice
  const isHers = call.doulaId === notice.doulaId && call.startsAt.getTime() === notice.forStart.getTime()
  const isStale = reader?.staffStatus === 'DISABLED' || (notice.kind === 'HANDED_OVER'
    // Revenu chez elle entre-temps, à la même heure
    ? isHers && call.status === 'BOOKED'
    : call.startsAt.getTime() !== notice.forStart.getTime() || (reader && !isHers) || call.status !== (STATUS[notice.kind] ?? 'BOOKED') || (notice.kind === 'FOLLOW_UP' && !call.notSuitableAt))
  // Un appel pris sans compte peut être celui d'une mère : son adresse la retrouve
  const person = reader ? { userId: notice.doulaId, email: reader.email } : { userId: call.userId, email: call.email }
  // Le rappel du téléphone n'a pas d'e-mail de secours : celui d'avant est déjà parti
  const isPush = notice.kind === 'SOON'
  const permit = isStale || notice.cancelledAt || (isPush && !person.userId) ? null : await maySend(db, `call:${notice.kind}`, { ...person, ...isPush ? { push: true } : {} }, now)
  if (!permit || (isPush && !await push(person.userId!, permit))) {
    await db.callNotice.update({ where: { id }, data: { cancelledAt: notice.cancelledAt ?? now, note: null, lead: null } })
    return 'skipped'
  }
  if (isPush) {
    await db.callNotice.updateMany({ where: { id }, data: { sentAt: new Date() } })
    return 'sent'
  }

  try {
    await send(seal(buildCallMail({ ...notice, hasNote: Boolean(notice.note), call, reader: reader ?? call.doula, siteUrl }), permit, siteUrl, `call-${id}`))
  }
  catch (error) {
    const code = (error as { code?: unknown } | null)?.code
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('call_mail_failed', { reason: `${typeof code === 'string' && /^\w+$/.test(code) ? code : 'error'}${again ? '' : ' uncertain'}` })
    if (isRefused(error)) await db.callNotice.update({ where: { id }, data: { cancelledAt: now, note: null, lead: null } })
    if (!again) return 'skipped'
    await db.callNotice.updateMany({ where: { id, claimedAt }, data: { claimedAt: null, tries: { decrement: 1 } } })
    // Sans la cause : la file garde le message d'erreur dans Redis, et il peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await db.callNotice.updateMany({ where: { id }, data: { sentAt: new Date() } })
  return 'sent'
}

/**
 * L'adresse ne compte que pour un appel sans compte : une ancienne adresse peut être reprise par quelqu'un d'autre.
 * Le mot d'une doula, après un appel ou avec une annulation, reste lisible ce temps-là dans l'espace de la mère. Ensuite, il s'efface.
 */
const WORD_LIFE = 30 * DAY
export async function readWord(db: PrismaClient, userId: string, now = new Date()) {
  const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
  const row = await db.callNotice.findFirst({
    where: { party: 'GUEST', note: { not: null }, kind: { in: ['FOLLOW_UP', 'CANCELLED'] }, sentAt: { gt: new Date(now.getTime() - WORD_LIFE) }, call: { is: { OR: [{ userId }, { email, userId: null }] } } },
    orderBy: { sentAt: 'desc' }, select: { note: true, lead: true, call: { select: { doula: { select: { firstName: true } } } } },
  })
  return row && { note: row.note!, lead: row.lead as Lead | null, doula: row.call.doula.firstName }
}
export const purgeWords = (db: PrismaClient, now = new Date()) => db.callNotice.updateMany({ where: { note: { not: null }, sentAt: { lt: new Date(now.getTime() - WORD_LIFE) } }, data: { note: null, lead: null } })
