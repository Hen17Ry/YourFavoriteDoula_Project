import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient } from '../../prisma/generated/client'
import type { WeeklyHours } from '../../shared/utils/calls'
import { getAppointmentBalance } from './appointments'
import { randomToken, sha256 } from './crypto'
import { recordEvent } from './journal'
import { cancelAllLogins } from './login-requests'
import { closeAllSessions } from './sessions'
import { listPaused } from './pause'

type Db = PrismaClient | Prisma.TransactionClient
/** Une invitation marche 48 heures, une seule fois. */
export const INVITATION_TTL = 48 * 60 * 60_000

/**
 * Reçoit des appels : compte actif, installation terminée, lien visio. La même règle partout, écrite une seule fois.
 * L'installation demande une session complète : sa double authentification a donc déjà été activée.
 */
export const BOOKABLE = { role: 'DOULA', staffStatus: 'ACTIVE', calendar: { is: { readyAt: { not: null }, meetingUrl: { not: null } } } } satisfies Prisma.UserWhereInput

export const listBookableDoulas = (db: Db) => db.user.findMany({ where: BOOKABLE, orderBy: { id: 'asc' }, select: { id: true, firstName: true } })
/**
 * Deux doulas au même prénom : `twin` donne l'adresse qui les distingue. Pour l'administrateur seulement, jamais pour une page
 * publique ni pour une mère.
 */
export async function tellApart<T extends { id: string, firstName: string }>(db: Db, rows: T[]): Promise<(T & { twin?: string })[]> {
  const team = await db.user.findMany({ where: { role: 'DOULA' }, select: { id: true, firstName: true, email: true } })
  const count = (name: string) => team.filter(({ firstName }) => firstName.trim().toLowerCase() === name.trim().toLowerCase()).length
  return rows.map((row) => {
    const twin = count(row.firstName) > 1 ? team.find(({ id }) => id === row.id)?.email : undefined
    return twin ? { ...row, twin } : row
  })
}
export const isBookable = async (db: Db, id: string) => await db.user.count({ where: { ...BOOKABLE, id } }) === 1

/** Un seul lien à la fois : le précédent ne marche plus. Renvoie le jeton, dont seule l'empreinte est gardée. */
export async function writeInvitation(tx: Prisma.TransactionClient, doulaId: string, now: Date): Promise<string> {
  const token = randomToken()
  const data = { tokenHash: sha256(token), expiresAt: new Date(now.getTime() + INVITATION_TTL), createdAt: now }
  await tx.doulaInvitation.upsert({ where: { doulaId }, create: { doulaId, ...data }, update: data })
  return token
}

interface NewDoula { actorId: string, firstName: string, email: string, country: string, timezone: string }
export type Invitation = { status: 'known' } | { status: 'invited', doula: { id: string, email: string, firstName: string }, token: string }

/**
 * Invite une doula. Une adresse déjà invitée reçoit un nouveau lien, une doula désactivée peut revenir. Toute autre
 * adresse connue est refusée : un compte a un seul rôle.
 */
export async function inviteDoula(db: PrismaClient, { actorId, firstName, email, country, timezone }: NewDoula, now = new Date()): Promise<Invitation> {
  try {
    return await db.$transaction(async (tx) => {
      const known = await tx.user.findUnique({ where: { email }, select: { id: true, role: true, staffStatus: true } })
      if (known && (known.role !== 'DOULA' || known.staffStatus === 'ACTIVE')) return { status: 'known' as const }
      const select = { id: true, email: true, firstName: true }
      const doula = known
        ? await tx.user.update({ where: { id: known.id }, data: { staffStatus: 'INVITED', firstName }, select })
        // Pays et fuseau provisoires : la doula choisit les siens avant d'être réservable
        : await tx.user.create({ data: { email, firstName, role: 'DOULA', staffStatus: 'INVITED', country, timezone }, select })
      const token = await writeInvitation(tx, doula.id, now)
      await recordEvent(tx, { actorId, action: 'doula_invited', targetId: doula.id })
      return { status: 'invited' as const, doula, token }
    })
  }
  catch (error) {
    // Deux demandes au même moment avec la même adresse
    if ((error as { code?: unknown } | null)?.code === 'P2002') return { status: 'known' }
    throw error
  }
}

/** Retire une invitation. Une adresse jamais entrée disparaît ; une ancienne doula redevient désactivée, avec son historique. */
export function cancelInvitation(db: PrismaClient, actorId: string, doulaId: string): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const doula = await tx.user.findFirst({
      where: { id: doulaId, role: 'DOULA', staffStatus: 'INVITED' },
      select: { twoFactor: { select: { userId: true } }, calendar: { select: { doulaId: true } }, _count: { select: { doulaDiscoveryCalls: true, doulaCohorts: true, doulaEnrollments: true, doulaAppointments: true, doulaMessages: true } } },
    })
    if (!doula) return false
    const hasHistory = Boolean(doula.twoFactor || doula.calendar) || Object.values(doula._count).some(n => n > 0)
    await tx.doulaInvitation.deleteMany({ where: { doulaId } })
    if (hasHistory) await tx.user.update({ where: { id: doulaId }, data: { staffStatus: 'DISABLED' } })
    else await tx.user.delete({ where: { id: doulaId } })
    await recordEvent(tx, { actorId, action: 'invitation_cancelled', targetId: doulaId })
    return true
  })
}

/** Utilise le lien, une seule fois. Expiré, remplacé, déjà utilisé ou inconnu : la même réponse. */
export function acceptInvitation(db: PrismaClient, token: string, now = new Date()): Promise<string | null> {
  return db.$transaction(async (tx) => {
    const tokenHash = sha256(token)
    const invitation = await tx.doulaInvitation.findUnique({ where: { tokenHash }, select: { doulaId: true } })
    // Deux clics en même temps : un seul efface la ligne
    const { count } = await tx.doulaInvitation.deleteMany({ where: { tokenHash, expiresAt: { gt: now } } })
    if (!invitation || !count) return null
    const { doulaId } = invitation
    const joined = await tx.user.updateMany({ where: { id: doulaId, role: { in: ['DOULA', 'REVIEWER'] }, staffStatus: 'INVITED' }, data: { staffStatus: 'ACTIVE' } })
    if (!joined.count) return null
    // Un relecteur n'a ni horaires, ni appels
    if ((await tx.reviewer.updateMany({ where: { userId: doulaId }, data: { joinedAt: now } })).count) {
      await recordEvent(tx, { actorId: doulaId, action: 'reviewer_joined', targetId: doulaId })
      return doulaId
    }
    // De retour après une absence : ses horaires sont à confirmer avant tout nouvel appel
    await tx.doulaCalendar.updateMany({ where: { doulaId }, data: { readyAt: null } })
    await recordEvent(tx, { actorId: doulaId, action: 'doula_joined', targetId: doulaId })
    return doulaId
  })
}

/** Fuseau, horaires et lien, en une fois. Ensuite seulement, elle est réservable. Renvoie false si c'est déjà fait. */
export function finishSetup(db: PrismaClient, doulaId: string, { timezone, hours, meetingUrl }: { timezone: string, hours: WeeklyHours[], meetingUrl: string }, now = new Date()): Promise<boolean> {
  return db.$transaction(async (tx) => {
    await tx.doulaCalendar.upsert({ where: { doulaId }, create: { doulaId }, update: {} })
    const { count } = await tx.doulaCalendar.updateMany({ where: { doulaId, readyAt: null }, data: { readyAt: now, meetingUrl } })
    if (!count) return false
    await tx.user.update({ where: { id: doulaId }, data: { timezone } })
    await tx.availabilityHours.deleteMany({ where: { doulaId } })
    await tx.availabilityHours.createMany({ data: hours.map(range => ({ ...range, doulaId })) })
    await recordEvent(tx, { actorId: doulaId, action: 'doula_ready', targetId: doulaId })
    return true
  })
}

/** Groupe ou suivi pas encore terminé. */
export const currentCohort = (now: Date) => ({ endsAt: { gt: now } }) satisfies Prisma.CohortWhereInput
export const currentEnrollment = (now: Date) => ({ status: { not: 'ENDED' }, endsAt: { gt: now } }) satisfies Prisma.EnrollmentWhereInput
const DAY = 24 * 60 * 60_000

/** L'équipe, avec son activité en nombres. */
export async function listDoulas(db: PrismaClient, now = new Date(), id?: string) {
  const doulas = await db.user.findMany({
    where: { role: 'DOULA', id },
    orderBy: [{ staffStatus: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
    select: {
      id: true, firstName: true, email: true, staffStatus: true, timezone: true, createdAt: true,
      twoFactor: { select: { userId: true } },
      invitation: { select: { expiresAt: true } },
      calendar: { select: { readyAt: true, meetingUrl: true, _count: { select: { hours: true, exceptions: { where: { kind: 'OPEN', lastDay: { gte: new Date(now.getTime() - DAY) } } } } } } },
      _count: { select: {
        doulaCohorts: { where: currentCohort(now) },
        doulaEnrollments: { where: currentEnrollment(now) },
      } },
    },
  })
  const count = async (where: Prisma.DiscoveryCallWhereInput) => new Map((await db.discoveryCall.groupBy({ by: ['doulaId'], where: { doulaId: { in: doulas.map(doula => doula.id) }, ...where }, _count: true })).map(row => [row.doulaId, row._count]))
  const upcoming = await count({ status: 'BOOKED', startsAt: { gt: now } })
  const done = await count({ status: 'COMPLETED', startsAt: { gt: new Date(now.getTime() - 30 * DAY), lte: now } })
  return doulas.map(({ staffStatus, twoFactor, invitation, calendar, _count, ...doula }) => ({
    ...doula,
    status: staffStatus!,
    invitationEnds: staffStatus === 'INVITED' ? invitation?.expiresAt ?? null : null,
    invitationExpired: staffStatus === 'INVITED' && !(invitation && invitation.expiresAt > now),
    hasTwoFactor: Boolean(twoFactor),
    /** Ce qui lui reste à faire. Sans sa double authentification, elle ne peut pas entrer dans son espace. */
    missing: staffStatus !== 'ACTIVE' ? null : !twoFactor ? 'twoFactor' as const : !calendar?.readyAt ? 'setup' as const : !calendar.meetingUrl ? 'link' as const : calendar._count.hours + calendar._count.exceptions ? null : 'hours' as const,
    upcomingCalls: upcoming.get(doula.id) ?? 0,
    recentCalls: done.get(doula.id) ?? 0,
    cohorts: _count.doulaCohorts,
    clients: _count.doulaEnrollments,
  }))
}

/** Téléphone perdu. Pour une doula seulement : celle d'un administrateur se retire par « pnpm mfa:reset », sur le serveur. */
export async function resetDoulaFactor(db: PrismaClient, redis: Redis, actorId: string, doulaId: string) {
  const doula = await db.user.findFirst({ where: { id: doulaId, role: 'DOULA', twoFactor: { isNot: null } }, select: { email: true, firstName: true } })
  if (!doula) return null
  // Avant : si Redis est arrêté, rien ne change. Après : une session ouverte entre-temps est coupée aussi.
  await closeAllSessions(redis, doulaId)
  const done = await db.$transaction(async (tx) => {
    const { count } = await tx.twoFactor.deleteMany({ where: { userId: doulaId, user: { role: 'DOULA' } } })
    if (count) await recordEvent(tx, { actorId, action: 'two_factor_reset', targetId: doulaId })
    return count === 1
  })
  await closeAllSessions(redis, doulaId)
  await cancelAllLogins(redis, doula.email)
  return done ? doula : null
}

/** Clientes et groupes d'une doula. Ni date de grossesse, ni accord, ni commande : ils n'aident pas à la suivre ici. */
export async function listClients(db: PrismaClient, doulaId: string, now = new Date()) {
  const clients = await db.enrollment.findMany({
    where: { doulaId, ...currentEnrollment(now) }, orderBy: [{ user: { firstName: 'asc' } }, { id: 'asc' }],
    select: { id: true, userId: true, user: { select: { firstName: true } }, cohort: { select: { name: true } }, offer: { select: OFFER_NAME } },
  })
  const cohorts = await db.cohort.findMany({
    where: { doulaId, ...currentCohort(now) }, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, capacity: true, startsAt: true, sessions: { where: { endsAt: { gt: now }, status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true } }, _count: { select: { enrollments: { where: currentEnrollment(now) } } } },
  })
  const paused = await listPaused(db, clients.map(({ userId }) => userId))
  return {
    clients: clients.map(({ id, userId, user, cohort, offer }) => ({ id, isPaused: paused.has(userId), firstName: user.firstName, cohort: cohort?.name ?? null, offer: offer.translations[0]?.name ?? '' })),
    cohorts: cohorts.map(({ sessions, _count, ...cohort }) => ({ ...cohort, next: sessions[0]?.startsAt ?? null, enrolled: _count.enrollments })),
  }
}
const OFFER_NAME = { translations: { where: { locale: 'FR' }, select: { name: true } } } as const

/** Une cliente. Celle d'une autre doula répond comme une cliente qui n'existe pas. */
export async function readClient(db: PrismaClient, doulaId: string, id: string, now = new Date()) {
  const row = await db.enrollment.findFirst({
    where: { id, doulaId, ...currentEnrollment(now) },
    select: {
      userId: true, startsAt: true, endsAt: true, includedAppointments: true, offer: { select: OFFER_NAME },
      cohort: { select: { id: true, name: true, sessions: { where: { status: 'SCHEDULED' }, orderBy: { startsAt: 'asc' }, select: { position: true, startsAt: true, endsAt: true, meetingUrl: true } } } },
      user: { select: { firstName: true, timezone: true } },
      appointments: { where: { status: 'SCHEDULED', endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: { id: true, startsAt: true, endsAt: true } },
    },
  })
  if (!row) return null
  const { userId, user, offer, ...client } = row
  // Rendez-vous passés : lequel a déjà son résumé ? Un nombre, jamais le texte.
  const past = await db.appointment.findMany({ where: { enrollmentId: id, startsAt: { lte: now }, status: { not: 'CANCELLED' } }, orderBy: { startsAt: 'desc' }, take: 20, select: { id: true, startsAt: true, endsAt: true, status: true, _count: { select: { summaries: true } } } })
  return { ...client, past: past.map(({ _count, ...item }) => ({ ...item, hasSummary: _count.summaries > 0 })), ...user, offer: offer.translations[0]?.name ?? '', pause: (await listPaused(db, [userId])).get(userId) ?? null, ...await getAppointmentBalance(db, id) }
}

/** Un groupe, ses séances et le prénom de ses clientes. */
export async function readCohort(db: PrismaClient, doulaId: string, id: string, now = new Date()) {
  const row = await db.cohort.findFirst({
    where: { id, doulaId, ...currentCohort(now) },
    select: {
      name: true, capacity: true, startsAt: true,
      sessions: { orderBy: { startsAt: 'asc' }, select: { id: true, position: true, status: true, startsAt: true, endsAt: true, meetingUrl: true, dates: { select: { startsAt: true, until: true } } } },
      enrollments: { where: currentEnrollment(now), orderBy: [{ user: { firstName: 'asc' } }, { id: 'asc' }], select: { id: true, userId: true, user: { select: { firstName: true } } } },
    },
  })
  if (!row) return null
  const { enrollments, ...cohort } = row
  const paused = await listPaused(db, enrollments.map(({ userId }) => userId))
  return { ...cohort, clients: enrollments.map(({ id, userId, user }) => ({ id, isPaused: paused.has(userId), firstName: user.firstName })) }
}
