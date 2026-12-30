import type { Redis } from 'ioredis'
import type { CallChannel, DiscoveryCall, Prisma, PrismaClient } from '../../prisma/generated/client'
import { CALL_MINUTES } from '../../shared/utils/calls'
import { planHandover, planNotices } from './call-notices'
import { sha256 } from './crypto'
import { isBookable, listBookableDoulas } from './doulas'
import { recordEvent } from './journal'
import type { Agenda } from './slots'
import { readSettings } from './settings'
import { computeSlots, findBusyRange, getFreeSlots, getWeek, isInsideHours, readAgenda } from './slots'

const DAY = 24 * 60 * 60_000
/**
 * Nouvelles réservations acceptées en 24 heures par doula, annulées comprises. Un robot qui change d'adresse IP et
 * d'e-mail ne peut pas remplir tout le calendrier : au-delà, la page dit de revenir demain.
 */
export const MAX_NEW_CALLS = 12
/** E-mails « tu as déjà un appel » vers une même personne, en 24 heures. */
export const MAX_REMINDED = 5

/** Un appel réservé ou déplacé prend la durée du moment. */
const getCallEnd = async (db: Prisma.TransactionClient | PrismaClient, startsAt: Date) => new Date(startsAt.getTime() + (await readSettings(db)).callMinutes * 60_000)

const countNewCalls = (db: Prisma.TransactionClient, doulaId: string, now: Date) =>
  db.discoveryCall.count({ where: { doulaId, createdAt: { gt: new Date(now.getTime() - DAY) } } })

/**
 * Une adresse qui a déjà un appel ne prend pas de second créneau. Si ce créneau restait libre à l'écran, ou le
 * redevenait plus tard, un inconnu saurait que cette personne a un appel. Un leurre l'occupe donc jusqu'à son
 * heure, compté partout comme un vrai appel, plafond de réservations compris.
 */
const decoyKey = (doulaId: string) => `call-decoys:${doulaId}`
export interface Decoys { busy: Agenda['busy'], recent: number }
export async function readDecoys(redis: Redis, doulaId: string, now: Date): Promise<Decoys> {
  const decoys = (await redis.zrangebyscore(decoyKey(doulaId), now.getTime(), '+inf')).map(member => member.split(':').map(Number) as [number, number, number?])
  return {
    // Sa durée est celle qu'un vrai appel aurait prise ce jour-là
    busy: decoys.map(([slot, , minutes = CALL_MINUTES]) => ({ startsAt: new Date(slot), endsAt: new Date(slot + minutes * 60_000), isCall: true })),
    recent: decoys.filter(([, createdAt]) => createdAt > now.getTime() - DAY).length,
  }
}
async function addDecoy(redis: Redis, doulaId: string, slot: Date, now: Date, minutes: number): Promise<void> {
  const key = decoyKey(doulaId)
  const createdAt = (member: string) => Number(member.split(':')[1])
  // La doula ne voit pas les leurres : ils ne doivent pas s'accumuler. Au-delà du plafond, le plus ancien s'en va.
  const others = (await redis.zrangebyscore(key, now.getTime(), '+inf')).sort((a, b) => createdAt(b) - createdAt(a))
  const extra = others.slice(MAX_NEW_CALLS - 1)
  // 100 jours : plus loin que toute réservation possible
  const write = redis.multi().zremrangebyscore(key, '-inf', now.getTime()).zadd(key, slot.getTime(), `${slot.getTime()}:${now.getTime()}:${minutes}`).pexpire(key, 100 * DAY)
  if (extra.length) write.zrem(key, ...extra)
  await write.exec()
}

const toIso = (slots: number[]) => slots.map(slot => new Date(slot).toISOString())

/** Créneaux d'une doula. Vide si elle a atteint son plafond du jour. */
export async function getPublicSlots(db: PrismaClient, redis: Redis, doulaId: string, now = new Date()): Promise<string[]> {
  const { busy: extraBusy, recent } = await readDecoys(redis, doulaId, now)
  if (await countNewCalls(db, doulaId, now) + recent >= MAX_NEW_CALLS) return []
  return toIso(await getFreeSlots(db, doulaId, now, { extraBusy }))
}

/** `doulas` : rangs dans la liste des doulas, la proposée d'abord. */
export interface OpenSlot { at: string, doulas: number[] }
export interface OpenSlots { doulas: { id: string, firstName: string }[], slots: OpenSlot[] }

/**
 * Créneaux de toutes les doulas, montrés à tout le monde : des heures et des prénoms, rien d'autre. À heure égale, la
 * première est celle qui a le moins d'appels cette semaine-là. Les leurres comptent comme de vrais appels : sinon,
 * l'ordre des prénoms dirait qu'une adresse avait déjà un appel.
 */
export async function getOpenSlots(db: PrismaClient, redis: Redis, now = new Date(), except?: string): Promise<OpenSlots> {
  const doulas = (await listBookableDoulas(db)).filter(({ id }) => id !== except)
  const open = new Map<number, { doula: number, calls: number }[]>()
  for (const [doula, { id }] of doulas.entries()) {
    const { busy: decoys, recent } = await readDecoys(redis, id, now)
    if (await countNewCalls(db, id, now) + recent >= MAX_NEW_CALLS) continue
    const agenda = await readAgenda(db, id, now)
    agenda.busy.push(...decoys)
    const weeks = new Map<string, number>()
    for (const { startsAt } of agenda.busy.filter(({ isCall }) => isCall)) {
      const week = getWeek(startsAt.getTime(), agenda.timezone)
      weeks.set(week, (weeks.get(week) ?? 0) + 1)
    }
    for (const slot of computeSlots(agenda, now)) {
      open.set(slot, [...open.get(slot) ?? [], { doula, calls: weeks.get(getWeek(slot, agenda.timezone)) ?? 0 }])
    }
  }
  return {
    doulas,
    slots: [...open].sort(([a], [b]) => a - b).map(([slot, list]) => ({ at: new Date(slot).toISOString(), doulas: list.sort((a, b) => a.calls - b.calls || a.doula - b.doula).map(({ doula }) => doula) })),
  }
}

type Placed = Pick<DiscoveryCall, 'id' | 'doulaId' | 'startsAt'>
async function getOwnSlots(db: Prisma.TransactionClient, redis: Redis, { id, doulaId, startsAt }: Placed, now: Date): Promise<number[]> {
  if (!await isBookable(db, doulaId)) return []
  const slots = await getFreeSlots(db, doulaId, now, { ignoreCallId: id, extraBusy: (await readDecoys(redis, doulaId, now)).busy })
  return slots.filter(slot => slot !== startsAt.getTime())
}

/** Créneaux où cet appel peut aller, le sien non compris : ceux de sa doula, et ceux des autres seulement si elle n'en a plus. */
export async function getCallMoveSlots(db: PrismaClient, redis: Redis, call: Placed, now = new Date()): Promise<OpenSlots & { other: boolean }> {
  const own = await getOwnSlots(db, redis, call, now)
  if (!own.length) return { ...await getOpenSlots(db, redis, now, call.doulaId), other: true }
  const { firstName } = await db.user.findUniqueOrThrow({ where: { id: call.doulaId }, select: { firstName: true } })
  return { doulas: [{ id: call.doulaId, firstName }], slots: toIso(own).map(at => ({ at, doulas: [0] })), other: false }
}

/** Une seule écriture à la fois par agenda : tout ce qui est relu ensuite ne peut plus bouger. Toujours dans le même ordre, sinon deux écritures s'attendraient sans fin. */
export async function lockAgendas(tx: Prisma.TransactionClient, ...doulaIds: string[]): Promise<void> {
  for (const id of [...new Set(doulaIds)].sort()) await tx.$executeRaw`SELECT lock_doula_agenda(${id}::uuid)`
}

/** La base refuse elle-même deux événements au même moment, même si une écriture oubliait le verrou. */
const isOverlap = (error: unknown) => /_no_overlap/.test(`${(error as Error | null)?.message} ${JSON.stringify((error as { meta?: unknown } | null)?.meta ?? '')}`)
export async function takenOnOverlap<T>(work: Promise<T>): Promise<T | { status: 'taken' }> {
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
    await lockAgendas(tx, doulaId)
    // Deux demandes de la même adresse chez deux doulas : la seconde doit voir la première
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${data.email}, 6))`
    // Relu sous le verrou : une doula désactivée pendant la réservation n'en reçoit plus
    if (!await isBookable(tx, doulaId)) return { status: 'taken' as const }
    // Leurres lus et posés sous le verrou : deux demandes en même temps reçoivent les mêmes réponses qu'avec un vrai appel
    const { busy: extraBusy, recent } = await readDecoys(redis, doulaId, now)
    if (!(await getFreeSlots(tx, doulaId, now, { extraBusy })).includes(data.startsAt.getTime())) return { status: 'taken' as const }
    const count = await countNewCalls(tx, doulaId, now) + recent + 1
    if (count > MAX_NEW_CALLS) return { status: 'full' as const }

    const existing = await tx.discoveryCall.findFirst({ where: { email: data.email, status: 'BOOKED', startsAt: { gt: now } }, orderBy: { startsAt: 'asc' } })
    if (existing) {
      // Un inconnu qui insiste ne remplit pas sa boîte. Rien ne le dit à l'écran, et elle n'est jamais empêchée de réserver
      if (await tx.callNotice.count({ where: { callId: existing.id, kind: 'EXISTING', createdAt: { gt: new Date(now.getTime() - DAY) } } }) < MAX_REMINDED) await planNotices(tx, existing, 'EXISTING', ['GUEST'], now)
      await addDecoy(redis, doulaId, data.startsAt, now, (await readSettings(tx)).callMinutes)
      return { status: 'booked' as const, count, existing: true }
    }
    const call = await tx.discoveryCall.create({ data: { ...data, doulaId, endsAt: await getCallEnd(tx, data.startsAt) } })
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

/** Confie un appel à une autre doula, avec ou sans nouvelle heure. L'agenda des deux doulas est déjà verrouillé. */
export async function handOverCall(tx: Prisma.TransactionClient, previous: DiscoveryCall, { doulaId, startsAt = previous.startsAt }: { doulaId: string, startsAt?: Date }, now: Date): Promise<void> {
  const moved = await tx.discoveryCall.update({ where: { id: previous.id }, data: { doulaId, startsAt, endsAt: await getCallEnd(tx, startsAt), moves: { increment: 1 } } })
  await planHandover(tx, previous, moved, now)
}

/**
 * Libère l'ancien créneau et prend le nouveau en une seule écriture. La doula reste la même. Une autre n'est acceptée
 * que si la sienne n'a vraiment plus de place : la page le propose, et cette fonction le revérifie.
 */
export async function moveCall(db: PrismaClient, redis: Redis, { id, doulaId }: Pick<DiscoveryCall, 'id' | 'doulaId'>, startsAt: Date, now = new Date(), toDoulaId = doulaId): Promise<{ status: 'moved' | 'taken' | 'ended' }> {
  return takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgendas(tx, doulaId, toDoulaId)
    const call = await tx.discoveryCall.findUniqueOrThrow({ where: { id } })
    if (!isUpcoming(call, now)) return { status: 'ended' as const }
    // Confié à une autre doula depuis l'ouverture de la page
    if (call.doulaId !== doulaId) return { status: 'taken' as const }
    const own = await getOwnSlots(tx, redis, call, now)
    if (toDoulaId !== doulaId) {
      if (own.length || !await isBookable(tx, toDoulaId)) return { status: 'taken' as const }
      const free = await getFreeSlots(tx, toDoulaId, now, { extraBusy: (await readDecoys(redis, toDoulaId, now)).busy })
      if (!free.includes(startsAt.getTime())) return { status: 'taken' as const }
      await handOverCall(tx, call, { doulaId: toDoulaId, startsAt }, now)
      return { status: 'moved' as const }
    }
    if (call.startsAt.getTime() === startsAt.getTime()) return { status: 'moved' as const }
    if (!own.includes(startsAt.getTime())) return { status: 'taken' as const }
    const moved = await tx.discoveryCall.update({ where: { id }, data: { startsAt, endsAt: await getCallEnd(tx, startsAt), moves: { increment: 1 } } })
    await planNotices(tx, moved, 'MOVED', ['GUEST', 'DOULA'], now)
    return { status: 'moved' as const }
  }))
}

type Canceller = 'GUEST' | 'DOULA' | { adminId: string }

/** Annule un appel à venir. La doula n'est prévenue que si l'annulation ne vient pas d'elle. Renvoie false s'il n'est plus annulable. */
export function cancelCall(db: PrismaClient, { id, doulaId }: Pick<DiscoveryCall, 'id' | 'doulaId'>, by: Canceller, note?: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockAgendas(tx, doulaId)
    const { count } = await tx.discoveryCall.updateMany({ where: { id, doulaId, status: 'BOOKED', startsAt: { gt: now } }, data: { status: 'CANCELLED' } })
    if (!count) return false
    const call = await tx.discoveryCall.findUniqueOrThrow({ where: { id } })
    await planNotices(tx, call, 'CANCELLED', by === 'DOULA' ? ['GUEST'] : ['GUEST', 'DOULA'], now, note || undefined)
    if (typeof by === 'object') await recordEvent(tx, { actorId: by.adminId, action: 'call_cancelled', targetId: id, details: { startsAt: call.startsAt.toISOString(), doulaId } })
    return true
  })
}

const forDoula = { id: true, firstName: true, email: true, phone: true, channel: true, timezone: true, startsAt: true, endsAt: true, status: true, notSuitableAt: true } as const

export const listUpcomingCalls = (db: PrismaClient, doulaId: string, now = new Date(), take?: number) =>
  db.discoveryCall.findMany({ where: { doulaId, status: 'BOOKED', endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: forDoula, take })

/** Les 50 derniers, annulés compris. */
export const listPastCalls = (db: PrismaClient, doulaId: string, now = new Date()) =>
  db.discoveryCall.findMany({ where: { doulaId, OR: [{ endsAt: { lte: now } }, { status: { not: 'BOOKED' } }] }, orderBy: { startsAt: 'desc' }, select: forDoula, take: 50 })

/** « Fait » ou « absente », une fois l'appel commencé. Peut se corriger. */
export async function markCall(db: PrismaClient, doulaId: string, id: string, status: 'COMPLETED' | 'NO_SHOW', now = new Date()): Promise<boolean> {
  const { count } = await db.discoveryCall.updateMany({ where: { id, doulaId, status: { not: 'CANCELLED' }, startsAt: { lte: now } }, data: { status, ...status === 'NO_SHOW' ? { notSuitableAt: null } : {} } })
  return count === 1
}

/** « Ce n'est pas adapté », après un appel fait. Refusé si une proposition est encore ouverte ou acceptée. Peut se corriger. */
export async function markUnsuitable(db: PrismaClient, doulaId: string, id: string, on: boolean, now = new Date()): Promise<boolean> {
  const { count } = await db.discoveryCall.updateMany({
    where: { id, doulaId, status: 'COMPLETED', proposals: { none: { OR: [{ status: 'ACCEPTED' }, { status: 'SENT', expiresAt: { gt: now } }] } } }, data: { notSuitableAt: on ? now : null },
  })
  return count === 1
}

/** Appels déjà pris qui ne tiennent plus dans les horaires. Ils restent prévus : à la doula de décider. */
export async function listConflicts(db: PrismaClient, doulaId: string, now = new Date()): Promise<string[]> {
  const agenda = await readAgenda(db, doulaId, now)
  return (await listUpcomingCalls(db, doulaId, now)).filter(call => !isInsideHours(agenda, call.startsAt, call.endsAt)).map(({ id }) => id)
}

/** `outside` : libre, mais hors de ses horaires. `busy` : déjà occupée à cette heure. */
export type Fit = 'free' | 'outside' | 'busy'
export interface Candidate { id: string, firstName: string, fit: Fit }

/** Les autres doulas qui pourraient reprendre cet appel, la meilleure d'abord. */
export async function listCallCandidates(db: Prisma.TransactionClient, call: Pick<DiscoveryCall, 'doulaId' | 'startsAt' | 'endsAt'>, now = new Date()): Promise<Candidate[]> {
  const candidates: (Candidate & { load: number })[] = []
  for (const doula of await listBookableDoulas(db)) {
    if (doula.id === call.doulaId) continue
    const agenda = await readAgenda(db, doula.id, now)
    const isBusy = await findBusyRange(db, doula.id, [call]) !== -1
    const fit = isBusy ? 'busy' : isInsideHours(agenda, call.startsAt, call.endsAt) ? 'free' : 'outside'
    const week = getWeek(call.startsAt.getTime(), agenda.timezone)
    candidates.push({ ...doula, fit, load: agenda.busy.filter(item => item.isCall && getWeek(item.startsAt.getTime(), agenda.timezone) === week).length })
  }
  const order: Fit[] = ['free', 'outside', 'busy']
  return candidates.sort((a, b) => order.indexOf(a.fit) - order.indexOf(b.fit) || a.load - b.load).map(({ load: _, ...candidate }) => candidate)
}

/** L'administrateur change la doula d'un appel, à la même heure. Un conflit d'horaire est refusé, ici et par la base. */
export async function reassignCall(db: PrismaClient, actorId: string, id: string, doulaId: string, now = new Date()): Promise<'done' | 'taken' | 'ended' | 'unknown'> {
  const found = await db.discoveryCall.findUnique({ where: { id }, select: { doulaId: true } })
  if (!found) return 'unknown'
  const result = await takenOnOverlap(db.$transaction(async (tx) => {
    await lockAgendas(tx, found.doulaId, doulaId)
    const call = await tx.discoveryCall.findUnique({ where: { id } })
    if (!call || !isUpcoming(call, now)) return 'ended' as const
    if (call.doulaId !== found.doulaId || call.doulaId === doulaId || !await isBookable(tx, doulaId)) return 'taken' as const
    await handOverCall(tx, call, { doulaId }, now)
    await recordEvent(tx, { actorId, action: 'call_reassigned', targetId: id, details: { startsAt: call.startsAt.toISOString(), doulaId } })
    return 'done' as const
  }))
  return typeof result === 'object' ? 'taken' : result
}

export interface CallFilter { period: 'upcoming' | 'past', doulaId?: string, status?: DiscoveryCall['status'], page: number }
const PER_PAGE = 50

/** Tous les appels, pour l'administrateur : heure, prénom, doula et état. Ni e-mail, ni numéro : il n'en a pas besoin. */
export async function listAllCalls(db: PrismaClient, { period, doulaId, status, page }: CallFilter, now = new Date()) {
  const rows = await db.discoveryCall.findMany({
    where: { doulaId, status, ...period === 'upcoming' ? { endsAt: { gt: now } } : { endsAt: { lte: now } } },
    orderBy: [{ startsAt: period === 'upcoming' ? 'asc' : 'desc' }, { id: 'asc' }],
    select: { id: true, firstName: true, channel: true, startsAt: true, status: true, doula: { select: { id: true, firstName: true } } },
    skip: (page - 1) * PER_PAGE, take: PER_PAGE + 1,
  })
  return { calls: rows.slice(0, PER_PAGE).map(call => ({ ...call, canChange: isUpcoming(call, now) })), hasMore: rows.length > PER_PAGE }
}
