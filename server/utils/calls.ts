import type { Redis } from 'ioredis'
import type { CallChannel, DiscoveryCall, Prisma, PrismaClient } from '../../prisma/generated/client'
import { CALL_MINUTES } from '../../shared/utils/calls'
import { planNotices } from './call-notices'
import { sha256 } from './crypto'
import type { Agenda } from './slots'
import { getFreeSlots, isInsideHours, readAgenda } from './slots'

const DAY = 24 * 60 * 60_000
/**
 * Nouvelles réservations acceptées en 24 heures, annulées comprises. Un robot qui change d'adresse IP et
 * d'e-mail ne peut pas remplir tout le calendrier : au-delà, la page dit de revenir demain.
 */
export const MAX_NEW_CALLS = 12

const getCallEnd = (startsAt: Date) => new Date(startsAt.getTime() + CALL_MINUTES * 60_000)

/** La doula qui prend les appels : la première à avoir ouvert son agenda. L'application n'en a qu'une. */
export async function getCallDoulaId(db: PrismaClient): Promise<string | null> {
  const calendar = await db.doulaCalendar.findFirst({
    where: { meetingUrl: { not: null }, doula: { role: { in: ['DOULA', 'ADMIN'] } } },
    orderBy: { createdAt: 'asc' }, select: { doulaId: true },
  })
  return calendar?.doulaId ?? null
}

const countNewCalls = (db: Prisma.TransactionClient, doulaId: string, now: Date) =>
  db.discoveryCall.count({ where: { doulaId, createdAt: { gt: new Date(now.getTime() - DAY) } } })

/**
 * Une adresse qui a déjà un appel ne prend pas de second créneau. Si ce créneau restait libre à l'écran, ou le
 * redevenait plus tard, un inconnu saurait que cette personne a un appel. Un leurre l'occupe donc jusqu'à son
 * heure, compté partout comme un vrai appel, plafond de réservations compris.
 */
const decoyKey = (doulaId: string) => `call-decoys:${doulaId}`
interface Decoys { busy: Agenda['busy'], recent: number }
async function readDecoys(redis: Redis, doulaId: string, now: Date): Promise<Decoys> {
  const decoys = (await redis.zrangebyscore(decoyKey(doulaId), now.getTime(), '+inf')).map(member => member.split(':').map(Number) as [number, number])
  return {
    busy: decoys.map(([slot]) => ({ startsAt: new Date(slot), endsAt: getCallEnd(new Date(slot)), isCall: true })),
    recent: decoys.filter(([, createdAt]) => createdAt > now.getTime() - DAY).length,
  }
}
async function addDecoy(redis: Redis, doulaId: string, slot: Date, now: Date): Promise<void> {
  const key = decoyKey(doulaId)
  const createdAt = (member: string) => Number(member.split(':')[1])
  // La doula ne voit pas les leurres : ils ne doivent pas s'accumuler. Au-delà du plafond, le plus ancien s'en va.
  const others = (await redis.zrangebyscore(key, now.getTime(), '+inf')).sort((a, b) => createdAt(b) - createdAt(a))
  const extra = others.slice(MAX_NEW_CALLS - 1)
  // 100 jours : plus loin que toute réservation possible
  const write = redis.multi().zremrangebyscore(key, '-inf', now.getTime()).zadd(key, slot.getTime(), `${slot.getTime()}:${now.getTime()}`).pexpire(key, 100 * DAY)
  if (extra.length) write.zrem(key, ...extra)
  await write.exec()
}

const toIso = (slots: number[]) => slots.map(slot => new Date(slot).toISOString())

/** Créneaux montrés à tout le monde : des heures, rien d'autre. */
export async function getPublicSlots(db: PrismaClient, redis: Redis, doulaId: string, now = new Date()): Promise<string[]> {
  const { busy: extraBusy, recent } = await readDecoys(redis, doulaId, now)
  if (await countNewCalls(db, doulaId, now) + recent >= MAX_NEW_CALLS) return []
  return toIso(await getFreeSlots(db, doulaId, now, { extraBusy }))
}

/** Créneaux où cet appel peut aller, le sien non compris. */
export async function getMoveSlots(db: PrismaClient, redis: Redis, { id, doulaId, startsAt }: Pick<DiscoveryCall, 'id' | 'doulaId' | 'startsAt'>, now = new Date()): Promise<string[]> {
  const slots = await getFreeSlots(db, doulaId, now, { ignoreCallId: id, extraBusy: (await readDecoys(redis, doulaId, now)).busy })
  return toIso(slots.filter(slot => slot !== startsAt.getTime()))
}

/** Une seule réservation à la fois par doula : tout ce qui est relu ensuite ne peut plus bouger. */
const lockAgenda = (tx: Prisma.TransactionClient, doulaId: string) => tx.$executeRaw`SELECT lock_doula_agenda(${doulaId}::uuid)`

/** La base refuse elle-même deux événements au même moment, même si une écriture oubliait le verrou. */
const isOverlap = (error: unknown) => /_no_overlap/.test(`${(error as Error | null)?.message} ${JSON.stringify((error as { meta?: unknown } | null)?.meta ?? '')}`)
async function takenOnOverlap<T>(work: Promise<T>): Promise<T | { status: 'taken' }> {
  try {
    return await work
  }
  catch (error) {
    if (isOverlap(error)) return { status: 'taken' }
    throw error
  }
}

export interface NewCall {
  /** Choisi avant : la réponse est la même que l'appel soit créé ou non. */
  id: string
  firstName: string
  email: string
  channel: CallChannel
  phone: string | null
  timezone: string
  userId: string | null
  startsAt: Date
}
/** `count` : réservations des dernières 24 heures, celle-ci comprise. `existing` : jamais dit à l'écran. */
export type Booking = { status: 'taken' | 'full' } | { status: 'booked', count: number, existing: boolean }

/** Réserve un appel. Tout est recalculé ici : l'heure reçue doit être un des créneaux libres à cet instant. */
export async function bookCall(db: PrismaClient, redis: Redis, doulaId: string, data: NewCall, now = new Date()): Promise<Booking> {
  return takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgenda(tx, doulaId)
    // Leurres lus et posés sous le verrou : deux demandes en même temps reçoivent les mêmes réponses qu'avec un vrai appel
    const { busy: extraBusy, recent } = await readDecoys(redis, doulaId, now)
    if (!(await getFreeSlots(tx, doulaId, now, { extraBusy })).includes(data.startsAt.getTime())) return { status: 'taken' as const }
    const count = await countNewCalls(tx, doulaId, now) + recent + 1
    if (count > MAX_NEW_CALLS) return { status: 'full' as const }

    const existing = await tx.discoveryCall.findFirst({ where: { email: data.email, status: 'BOOKED', startsAt: { gt: now } }, orderBy: { startsAt: 'asc' } })
    if (existing) {
      await planNotices(tx, existing, 'EXISTING', ['GUEST'], now)
      await addDecoy(redis, doulaId, data.startsAt, now)
      return { status: 'booked' as const, count, existing: true }
    }
    const call = await tx.discoveryCall.create({ data: { ...data, doulaId, endsAt: getCallEnd(data.startsAt) } })
    await planNotices(tx, call, 'BOOKED', ['GUEST', 'DOULA'], now)
    return { status: 'booked' as const, count, existing: false }
  }))
}

/** Appel ouvert par un lien personnel. Null : lien inconnu, ou appel terminé. */
export async function findCallByToken(db: PrismaClient, token: string, now = new Date()) {
  const link = await db.callLink.findUnique({ where: { tokenHash: sha256(token) }, include: { call: true } })
  return link && link.call.endsAt > now ? link.call : null
}

/** Encore modifiable : prévu, et pas commencé. */
export const isUpcoming = (call: Pick<DiscoveryCall, 'status' | 'startsAt'>, now = new Date()) => call.status === 'BOOKED' && call.startsAt > now

/** Libère l'ancien créneau et prend le nouveau en une seule écriture. */
export async function moveCall(db: PrismaClient, redis: Redis, { id, doulaId }: Pick<DiscoveryCall, 'id' | 'doulaId'>, startsAt: Date, now = new Date()): Promise<{ status: 'moved' | 'taken' | 'ended' }> {
  return takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgenda(tx, doulaId)
    const { busy: extraBusy } = await readDecoys(redis, doulaId, now)
    const call = await tx.discoveryCall.findUniqueOrThrow({ where: { id } })
    if (!isUpcoming(call, now)) return { status: 'ended' as const }
    if (call.startsAt.getTime() === startsAt.getTime()) return { status: 'moved' as const }
    if (!(await getFreeSlots(tx, doulaId, now, { ignoreCallId: id, extraBusy })).includes(startsAt.getTime())) return { status: 'taken' as const }
    const moved = await tx.discoveryCall.update({ where: { id }, data: { startsAt, endsAt: getCallEnd(startsAt), moves: { increment: 1 } } })
    await planNotices(tx, moved, 'MOVED', ['GUEST', 'DOULA'], now)
    return { status: 'moved' as const }
  }))
}

/** Annule un appel à venir. La doula n'est prévenue que si l'annulation ne vient pas d'elle. Renvoie false s'il n'est plus annulable. */
export function cancelCall(db: PrismaClient, { id, doulaId }: Pick<DiscoveryCall, 'id' | 'doulaId'>, by: 'GUEST' | 'DOULA', note?: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockAgenda(tx, doulaId)
    const { count } = await tx.discoveryCall.updateMany({ where: { id, doulaId, status: 'BOOKED', startsAt: { gt: now } }, data: { status: 'CANCELLED' } })
    if (!count) return false
    const call = await tx.discoveryCall.findUniqueOrThrow({ where: { id } })
    await planNotices(tx, call, 'CANCELLED', by === 'DOULA' ? ['GUEST'] : ['GUEST', 'DOULA'], now, note || undefined)
    return true
  })
}

const forDoula = { id: true, firstName: true, email: true, phone: true, channel: true, timezone: true, startsAt: true, endsAt: true, status: true } as const

export const listUpcomingCalls = (db: PrismaClient, doulaId: string, now = new Date(), take?: number) =>
  db.discoveryCall.findMany({ where: { doulaId, status: 'BOOKED', endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: forDoula, take })

/** Les 50 derniers, annulés compris. */
export const listPastCalls = (db: PrismaClient, doulaId: string, now = new Date()) =>
  db.discoveryCall.findMany({ where: { doulaId, OR: [{ endsAt: { lte: now } }, { status: { not: 'BOOKED' } }] }, orderBy: { startsAt: 'desc' }, select: forDoula, take: 50 })

/** « Fait » ou « absente », une fois l'appel commencé. Peut se corriger. */
export async function markCall(db: PrismaClient, doulaId: string, id: string, status: 'COMPLETED' | 'NO_SHOW', now = new Date()): Promise<boolean> {
  const { count } = await db.discoveryCall.updateMany({ where: { id, doulaId, status: { not: 'CANCELLED' }, startsAt: { lte: now } }, data: { status } })
  return count === 1
}

/** Appels déjà pris qui ne tiennent plus dans les horaires. Ils restent prévus : à la doula de décider. */
export async function listConflicts(db: PrismaClient, doulaId: string, now = new Date()): Promise<string[]> {
  const agenda = await readAgenda(db, doulaId, now)
  return (await listUpcomingCalls(db, doulaId, now)).filter(call => !isInsideHours(agenda, call.startsAt, call.endsAt)).map(({ id }) => id)
}
