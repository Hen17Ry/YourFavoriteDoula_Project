import type { Redis } from 'ioredis'
import type { CallChannel, DiscoveryCall, Prisma, PrismaClient } from '../../prisma/generated/client'
import { isJoinable } from '../../shared/utils/agenda'
import type { Lead } from '../../shared/utils/calls'
import { dropFollowUp, planFollowUp, planHandover, planMissed, planNotices } from './call-notices'
import { isBookable, listBookableDoulas, tellApart } from './doulas'
import { dropHold, CALL_HOLD_MINUTES, listHolds, MAX_HOLDS, readHeld, toBusy, writeHold } from './holds'
import type { Hold } from './holds'
import { recordEvent } from './journal'
import { readSettings } from './settings'
import { computeSlots, findBusyRange, getFreeSlots, getWeek, isInsideHours, readAgenda } from './slots'

const DAY = 24 * 60 * 60_000
/**
 * Nouvelles réservations acceptées en 24 heures par doula, annulées comprises. Un robot qui change d'adresse IP et
 * d'e-mail ne peut pas remplir tout le calendrier : au-delà, la page dit de revenir demain.
 */
export const MAX_NEW_CALLS = 12
/** Un appel réservé ou déplacé prend la durée du moment. */
const getCallEnd = async (db: Prisma.TransactionClient | PrismaClient, startsAt: Date) => new Date(startsAt.getTime() + (await readSettings(db)).callMinutes * 60_000)

const countNewCalls = (db: Prisma.TransactionClient, doulaId: string, now: Date) =>
  db.discoveryCall.count({ where: { doulaId, createdAt: { gt: new Date(now.getTime() - DAY) } } })

const toIso = (slots: number[]) => slots.map(slot => new Date(slot).toISOString())

/** Créneaux d'une doula. Vide si elle a atteint son plafond du jour. */
export async function getPublicSlots(db: PrismaClient, redis: Redis, doulaId: string, now = new Date()): Promise<string[]> {
  const extraBusy = await readHeld(redis, doulaId, now)
  if (await countNewCalls(db, doulaId, now) + extraBusy.length >= MAX_NEW_CALLS) return []
  return toIso(await getFreeSlots(db, doulaId, now, { extraBusy }))
}

/** `doulas` : rangs dans la liste des doulas, la proposée d'abord. */
export interface OpenSlot { at: string, doulas: number[] }
export interface OpenSlots { doulas: { id: string, firstName: string }[], slots: OpenSlot[] }

/**
 * Créneaux de toutes les doulas, montrés à tout le monde : des heures et des prénoms, rien d'autre. À heure égale, la
 * première est celle qui a le moins d'appels cette semaine-là. Une heure gardée compte comme un appel.
 */
export async function getOpenSlots(db: PrismaClient, redis: Redis, now = new Date(), except?: string): Promise<OpenSlots> {
  const doulas = (await listBookableDoulas(db)).filter(({ id }) => id !== except)
  const open = new Map<number, { doula: number, calls: number }[]>()
  const holds = await listHolds(redis, now)
  for (const [doula, { id }] of doulas.entries()) {
    const held = toBusy(holds, id)
    if (await countNewCalls(db, id, now) + held.length >= MAX_NEW_CALLS) continue
    const agenda = await readAgenda(db, id, now)
    agenda.busy.push(...held)
    const weeks = new Map<string, number>()
    for (const { startsAt } of agenda.busy.filter(({ isCall }) => isCall)) {
      const week = getWeek(startsAt.getTime(), agenda.timezone)
      weeks.set(week, (weeks.get(week) ?? 0) + 1)
    }
    for (const slot of computeSlots(agenda, now)) {
      open.set(slot, [...open.get(slot) ?? [], { doula, calls: weeks.get(getWeek(slot, agenda.timezone)) ?? 0 }])
    }
  }
  // Une doula sans aucune heure libre n'est pas montrée : les autres gardent leur ordre
  const shown = doulas.map((_, index) => index).filter(index => [...open.values()].some(list => list.some(({ doula }) => doula === index)))
  return {
    doulas: shown.map(index => doulas[index]!),
    slots: [...open].sort(([a], [b]) => a - b).map(([slot, list]) => ({ at: new Date(slot).toISOString(), doulas: list.sort((a, b) => a.calls - b.calls || a.doula - b.doula).map(({ doula }) => shown.indexOf(doula)) })),
  }
}

type Placed = Pick<DiscoveryCall, 'id' | 'doulaId' | 'startsAt'>
async function getOwnSlots(db: Prisma.TransactionClient, redis: Redis, { id, doulaId, startsAt }: Placed, now: Date): Promise<number[]> {
  if (!await isBookable(db, doulaId)) return []
  const slots = await getFreeSlots(db, doulaId, now, { ignoreCallId: id, extraBusy: await readHeld(redis, doulaId, now) })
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

/** Une seule place à la fois dans la liste des heures gardées, toutes doulas comprises. Toujours après le verrou des agendas. */
const lockHolds = (tx: Prisma.TransactionClient) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('call-holds', 7))`

export type HoldRequest = Pick<Hold, 'id' | 'doulaId' | 'email' | 'ip' | 'browser'> & { startsAt: Date }
export type HoldResult = { status: 'held', id: string, until: Date } | { status: 'taken' | 'full' } | { status: 'busy', until: Date }

/**
 * Garde une heure pendant que la personne confirme son adresse. Ne lit aucun compte : la réponse ne peut donc rien en dire. Le même
 * navigateur n'en garde qu'une par adresse. Trop d'heures pour une même adresse : la plus ancienne s'en va, sinon un inconnu
 * empêcherait quelqu'un de réserver. Trop pour une même origine : refusé.
 */
export function holdCall(db: PrismaClient, redis: Redis, { startsAt, ...request }: HoldRequest, now = new Date()): Promise<HoldResult> {
  const { doulaId } = request
  return db.$transaction(async (tx) => {
    await lockAgendas(tx, doulaId)
    await lockHolds(tx)
    if (!await isBookable(tx, doulaId)) return { status: 'taken' as const }
    const all = await listHolds(redis, now)
    const mine = all.find(hold => hold.browser === request.browser && hold.email === request.email)
    let others = all.filter(hold => hold !== mine)
    const sameEmail = others.filter(hold => hold.email === request.email).sort((a, b) => b.until - a.until).slice(MAX_HOLDS.email - 1)
    others = others.filter(hold => !sameEmail.includes(hold))
    const sameIp = others.filter(hold => hold.ip === request.ip)
    if (sameIp.length >= MAX_HOLDS.ip) return { status: 'busy' as const, until: new Date(Math.min(...sameIp.map(({ until }) => until))) }
    const extraBusy = toBusy(others, doulaId)
    if (!(await getFreeSlots(tx, doulaId, now, { extraBusy })).includes(startsAt.getTime())) return { status: 'taken' as const }
    if (await countNewCalls(tx, doulaId, now) + extraBusy.length >= MAX_NEW_CALLS) return { status: 'full' as const }
    // Un nouvel e-mail pour la même heure ne la garde pas plus longtemps
    const same = mine?.doulaId === doulaId && mine.startsAt === startsAt.getTime() ? mine : null
    const hold = { ...request, id: same?.id ?? request.id, startsAt: startsAt.getTime(), minutes: (await readSettings(tx)).callMinutes, until: same?.until ?? now.getTime() + CALL_HOLD_MINUTES * 60_000 }
    await writeHold(redis, hold, [...mine ? [mine] : [], ...sameEmail], now)
    return { status: 'held' as const, id: hold.id, until: new Date(hold.until) }
  })
}

export interface NewCall {
  firstName: string
  email: string
  channel: CallChannel
  phone: string | null
  timezone: string
  userId: string
  startsAt: Date
}
/** `count` : réservations des dernières 24 heures, celle-ci comprise. `existing` : elle a déjà un appel, rien n'est créé. */
export type Booking = { status: 'taken' | 'full' | 'existing' } | { status: 'booked', id: string, count: number }

/**
 * Réserve un appel, pour une mère connectée ou dont l'adresse vient d'être confirmée. Tout est recalculé ici : l'heure reçue doit
 * être libre à cet instant. `holdId` : l'heure gardée pour elle, qui ne la gêne pas.
 */
export async function bookCall(db: PrismaClient, redis: Redis, doulaId: string, data: NewCall, now = new Date(), holdId?: string): Promise<Booking> {
  const result = await takenOnOverlap<Booking>(db.$transaction(async (tx) => {
    await lockAgendas(tx, doulaId)
    // Deux demandes de la même personne chez deux doulas : la seconde doit voir la première
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${data.email}, 6))`
    if (await tx.discoveryCall.findFirst({ where: { OR: [{ userId: data.userId }, { email: data.email, userId: null }], status: 'BOOKED', startsAt: { gt: now } }, select: { id: true } })) return { status: 'existing' }
    // Relu sous le verrou : une doula désactivée pendant la réservation n'en reçoit plus
    if (!await isBookable(tx, doulaId)) return { status: 'taken' }
    const extraBusy = await readHeld(redis, doulaId, now, holdId)
    if (!(await getFreeSlots(tx, doulaId, now, { extraBusy })).includes(data.startsAt.getTime())) return { status: 'taken' }
    const count = await countNewCalls(tx, doulaId, now) + 1
    if (count + extraBusy.length > MAX_NEW_CALLS) return { status: 'full' }
    const call = await tx.discoveryCall.create({ data: { ...data, doulaId, endsAt: await getCallEnd(tx, data.startsAt) } })
    await planNotices(tx, call, 'BOOKED', ['GUEST', 'DOULA'], now)
    return { status: 'booked', id: call.id, count }
  }))
  if (holdId) await dropHold(redis, holdId, now)
  return result
}

/** Son appel à venir ou en cours : par son compte, ou par son adresse confirmée si l’appel n’a pas de compte. */
export async function findOwnCall(db: Prisma.TransactionClient | PrismaClient, userId: string, now = new Date()) {
  const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
  return db.discoveryCall.findFirst({ where: { status: 'BOOKED', endsAt: { gt: now }, OR: [{ userId }, { email, userId: null }] }, orderBy: { startsAt: 'asc' }, include: { doula: { select: { firstName: true } } } })
}

/** La page d'appel, une fois la salle ouverte. Un appel par téléphone n'en a pas. */
export const getCallRoom = (call: Pick<DiscoveryCall, 'id' | 'channel' | 'startsAt' | 'endsAt'>, now = new Date()) => call.channel === 'VIDEO' && isJoinable(call, now.getTime()) ? `/espace/appel/${call.id}` : null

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
      const free = await getFreeSlots(tx, toDoulaId, now, { extraBusy: await readHeld(redis, toDoulaId, now) })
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

/** Annule un appel à venir. Les deux reçoivent l'annulation : elle retire aussi l'heure de leur calendrier. Renvoie false s'il n'est plus annulable. */
export function cancelCall(db: PrismaClient, { id, doulaId }: Pick<DiscoveryCall, 'id' | 'doulaId'>, by: Canceller, note?: string, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await lockAgendas(tx, doulaId)
    const { count } = await tx.discoveryCall.updateMany({ where: { id, doulaId, status: 'BOOKED', startsAt: { gt: now } }, data: { status: 'CANCELLED', moves: { increment: 1 } } })
    if (!count) return false
    const call = await tx.discoveryCall.findUniqueOrThrow({ where: { id } })
    await planNotices(tx, call, 'CANCELLED', ['GUEST', 'DOULA'], now, note || undefined)
    if (typeof by === 'object') await recordEvent(tx, { actorId: by.adminId, action: 'call_cancelled', targetId: id, details: { startsAt: call.startsAt.toISOString(), doulaId } })
    return true
  })
}

const forDoula = { id: true, firstName: true, email: true, phone: true, channel: true, timezone: true, startsAt: true, endsAt: true, status: true, moves: true, notSuitableAt: true, notSuitableNote: true, notices: { where: { kind: 'FOLLOW_UP', cancelledAt: null }, select: { sentAt: true } } } satisfies Prisma.DiscoveryCallSelect

export const listUpcomingCalls = (db: PrismaClient, doulaId: string, now = new Date(), take?: number) =>
  db.discoveryCall.findMany({ where: { doulaId, status: 'BOOKED', endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: forDoula, take })

/** Les 50 derniers, annulés compris. */
export const listPastCalls = (db: PrismaClient, doulaId: string, now = new Date()) =>
  db.discoveryCall.findMany({ where: { doulaId, OR: [{ endsAt: { lte: now } }, { status: { not: 'BOOKED' } }] }, orderBy: { startsAt: 'desc' }, select: forDoula, take: 50 })

/** « Fait » ou « absente », une fois l'appel commencé. Peut se corriger. Une absence prévoit un mot sans reproche pour la mère. */
export const markCall = (db: PrismaClient, doulaId: string, id: string, status: 'COMPLETED' | 'NO_SHOW', now = new Date()): Promise<boolean> => db.$transaction(async (tx) => {
  const { count } = await tx.discoveryCall.updateMany({ where: { id, doulaId, status: { not: 'CANCELLED' }, startsAt: { lte: now } }, data: { status, ...status === 'NO_SHOW' ? { notSuitableAt: null, notSuitableNote: null } : {} } })
  if (!count) return false
  if (status === 'NO_SHOW') await planMissed(tx, await tx.discoveryCall.findUniqueOrThrow({ where: { id } }), now)
  return true
})

/** `reason` : une note courte pour la doula, dans l'export de la mère. `message` : le mot que la mère reçoit. Vides, rien ne part. */
export interface Unsuitable { reason: string, message: string, lead: Lead | null }
/**
 * « Ce n'est pas adapté », après un appel fait. Refusé si une proposition est encore ouverte ou acceptée. La mère ne voit jamais ces
 * mots. `null` : la doula change d'avis, et un mot encore en attente ne part pas.
 */
export const markUnsuitable = (db: PrismaClient, doulaId: string, id: string, choice: Unsuitable | null, now = new Date()): Promise<boolean> => db.$transaction(async (tx) => {
  const free = { id, doulaId, status: 'COMPLETED', proposals: { none: { OR: [{ status: 'ACCEPTED' }, { status: 'SENT', expiresAt: { gt: now } }] } } } satisfies Prisma.DiscoveryCallWhereInput
  // Déjà noté : un double appui ne prévoit pas un second mot
  const { count } = await tx.discoveryCall.updateMany({ where: { ...free, ...choice ? { notSuitableAt: null } : {} }, data: { notSuitableAt: choice ? now : null, notSuitableNote: choice?.reason || null } })
  if (!count) return await tx.discoveryCall.count({ where: free }) === 1
  if (!choice) await dropFollowUp(tx, id, now)
  else if (choice.message) await planFollowUp(tx, await tx.discoveryCall.findUniqueOrThrow({ where: { id } }), { note: choice.message, lead: choice.lead }, now)
  return true
})

/** Appels déjà pris qui ne tiennent plus dans les horaires. Ils restent prévus : à la doula de décider. */
export async function listConflicts(db: PrismaClient, doulaId: string, now = new Date()): Promise<string[]> {
  const agenda = await readAgenda(db, doulaId, now)
  return (await listUpcomingCalls(db, doulaId, now)).filter(call => !isInsideHours(agenda, call.startsAt, call.endsAt)).map(({ id }) => id)
}

/** `outside` : libre, mais hors de ses horaires. `busy` : déjà occupée à cette heure. */
export type Fit = 'free' | 'outside' | 'busy'
export interface Candidate { id: string, firstName: string, twin?: string, fit: Fit }

/** Les autres doulas qui pourraient reprendre cet appel, la meilleure d'abord. */
export async function listCallCandidates(db: Prisma.TransactionClient, call: Pick<DiscoveryCall, 'doulaId' | 'startsAt' | 'endsAt'>, now = new Date()): Promise<Candidate[]> {
  const candidates: (Candidate & { load: number })[] = []
  for (const doula of await tellApart(db, await listBookableDoulas(db))) {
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
