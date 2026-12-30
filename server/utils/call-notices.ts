import type { CallNoticeKind, CallParty, DiscoveryCall, Prisma, PrismaClient } from '../../prisma/generated/client'
import { randomToken, sha256 } from './crypto'
import { buildCallMail } from './call-mails'
import type { SealedMail } from './mail'
import { maySend, seal } from './may-send'
import { logSecurity } from './security-log'
import { readSettings } from './settings'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const REMINDERS: CallNoticeKind[] = ['DAY_BEFORE', 'HOUR_BEFORE']
/** Un message pris par un processus qui s'est arrêté peut repartir après ce temps. Jamais un rappel. */
const STALE = 5 * MINUTE

type Call = Pick<DiscoveryCall, 'id' | 'startsAt' | 'doulaId'>

/** Un appel annulé ou déplacé : plus aucun ancien message ne part. Sauf « cet appel n'est plus à toi », qui reste vrai. */
const dropPending = (tx: Prisma.TransactionClient, callId: string, now: Date) =>
  tx.callNotice.updateMany({ where: { callId, sentAt: null, cancelledAt: null, kind: { not: 'HANDED_OVER' } }, data: { cancelledAt: now, note: null } })

/** Les deux rappels, aux délais choisis dans « E-mails et rappels ». Un rappel déjà en retard ne sert à rien : la confirmation vient de partir. */
async function getReminders(tx: Prisma.TransactionClient, base: { callId: string, party: CallParty, doulaId: string | null, forStart: Date }[], start: number, now: Date): Promise<Prisma.CallNoticeCreateManyInput[]> {
  const { firstReminderHours, lastReminderMinutes } = await readSettings(tx)
  const first = start - firstReminderHours * HOUR, last = start - lastReminderMinutes * MINUTE
  return [
    ...first > now.getTime() ? base.map(item => ({ ...item, kind: 'DAY_BEFORE' as const, sendAt: new Date(first), expiresAt: new Date(start - 2 * HOUR) })) : [],
    ...last > now.getTime() ? base.map(item => ({ ...item, kind: 'HOUR_BEFORE' as const, sendAt: new Date(last), expiresAt: new Date(start) })) : [],
  ]
}
const addressTo = (call: Call, party: CallParty) => ({ callId: call.id, party, doulaId: party === 'DOULA' ? call.doulaId : null, forStart: call.startsAt })
const soon = (start: number, now: Date) => new Date(Math.min(start, now.getTime() + DAY))

/**
 * Écrit les messages à envoyer, dans la même transaction que l'appel : soit les deux existent, soit aucun.
 * Le processus d'envoi (worker/) les lit ensuite ici, et jamais dans Redis.
 */
export async function planNotices(tx: Prisma.TransactionClient, call: Call, kind: CallNoticeKind, parties: CallParty[], now: Date, note?: string): Promise<void> {
  if (kind !== 'EXISTING') await dropPending(tx, call.id, now)
  const start = call.startsAt.getTime()
  const base = parties.map(party => addressTo(call, party))
  const planned: Prisma.CallNoticeCreateManyInput[] = base.map(item => ({ ...item, kind, sendAt: now, expiresAt: kind === 'CANCELLED' ? new Date(now.getTime() + DAY) : soon(start, now), note }))
  if (kind === 'BOOKED' || kind === 'MOVED') planned.push(...await getReminders(tx, base, start, now))
  // Un appel remis à une heure dont le rappel est déjà parti : l'index unique garde un seul rappel
  await tx.callNotice.createMany({ data: planned, skipDuplicates: true })
}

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
 * La personne a changé d'adresse : les liens envoyés à l'ancienne ne marchent plus, et la nouvelle reçoit une
 * confirmation avec un lien neuf. Un appel pris exprès avec une autre adresse ne change pas. Les rappels, eux, lisent l'adresse au moment de partir.
 */
export async function moveCallsToEmail(tx: Prisma.TransactionClient, userId: string, previous: string, email: string, now = new Date()): Promise<void> {
  const calls = await tx.discoveryCall.findMany({ where: { userId, email: previous, status: 'BOOKED', startsAt: { gt: now } } })
  for (const { id, startsAt } of calls) {
    await tx.discoveryCall.update({ where: { id }, data: { email } })
    await tx.callLink.deleteMany({ where: { callId: id } })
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

const DOULA = { email: true, firstName: true, timezone: true, staffStatus: true, calendar: { select: { meetingUrl: true } } } as const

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
export async function deliverNotice(db: PrismaClient, id: string, send: (mail: SealedMail) => Promise<void>, siteUrl: string, now = new Date()): Promise<'sent' | 'skipped'> {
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
    : call.startsAt.getTime() !== notice.forStart.getTime() || (reader && !isHers) || (call.status !== 'BOOKED' && notice.kind !== 'CANCELLED'))
  // Un appel pris sans compte peut être celui d'une mère : son adresse la retrouve
  const permit = isStale || notice.cancelledAt ? null : await maySend(db, `call:${notice.kind}`, reader ? { userId: notice.doulaId, email: reader.email } : { userId: call.userId, email: call.email }, now)
  if (!permit) {
    await db.callNotice.update({ where: { id }, data: { cancelledAt: notice.cancelledAt ?? now, note: null } })
    return 'skipped'
  }

  // Un jeton neuf par e-mail : la base n'en garde que l'empreinte, et ne pourrait pas redonner l'ancien.
  const token = notice.party === 'GUEST' && notice.kind !== 'CANCELLED' ? randomToken() : undefined
  if (token) await db.callLink.create({ data: { tokenHash: sha256(token), callId: call.id } })
  try {
    await send(seal(buildCallMail({ ...notice, call, reader: reader ?? call.doula, token, siteUrl }), permit, siteUrl))
  }
  catch (error) {
    const code = (error as { code?: unknown } | null)?.code
    const again = isSurelyNotSent(error) && !isRefused(error)
    logSecurity('call_mail_failed', { reason: `${typeof code === 'string' && /^\w+$/.test(code) ? code : 'error'}${again ? '' : ' uncertain'}` })
    if (isRefused(error)) await db.callNotice.update({ where: { id }, data: { cancelledAt: now, note: null } })
    if (!again) return 'skipped'
    if (token) await db.callLink.deleteMany({ where: { tokenHash: sha256(token) } })
    await db.callNotice.updateMany({ where: { id, claimedAt }, data: { claimedAt: null, tries: { decrement: 1 } } })
    // Sans la cause : la file garde le message d'erreur dans Redis, et il peut contenir une adresse
    // eslint-disable-next-line preserve-caught-error
    throw new Error('Envoi impossible')
  }
  await db.callNotice.updateMany({ where: { id }, data: { sentAt: new Date(), note: null } })
  return 'sent'
}
