import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient, UserRole } from '../../prisma/generated/client'
import { recordEvent } from './journal'
import { cancelAllLogins } from './login-requests'
import { clearLimit, LIMITS } from './rate-limit'
import { stopInstallments } from './refunds'
import { lockSale, recordSale } from './sale-journal'
import { alertAdmins } from './sale-notices'
import { forgetWaiting } from './waiting-call'
import { noteErasure } from './erasures'
import { closeAllSessions } from './sessions'
import { hasRooms, useRooms } from './rooms'
import { eraseRecordingFiles } from './rooms/recordings'

/**
 * Avant toute suppression : plus aucun prélèvement ne part, la carte est oubliée et l'administrateur est prévenu s'il
 * restait des échéances. Règle « À VALIDER par un juriste » : question 5 de docs/points-juridiques.md.
 */
async function settlePendingInstallments(tx: Prisma.TransactionClient, { userId, email, now }: { userId: string, email: string, now: Date }): Promise<void> {
  const mine = { OR: [{ userId }, { proposal: { call: { OR: [{ userId }, { email, userId: null }] } } }] } satisfies Prisma.OrderWhereInput
  // Toujours dans le même ordre : deux opérations ne s'attendent pas l'une l'autre
  for (const { id: orderId, proposalId } of await tx.order.findMany({ where: mine, orderBy: { id: 'asc' }, select: { id: true, proposalId: true } })) {
    await lockSale(tx, { proposalId, orderId })
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
    const stopped = await stopInstallments(tx, orderId, { proposalId, actor: 'MOTHER' }, now)
    if (order.status === 'PENDING') await tx.order.update({ where: { id: orderId }, data: { status: 'CANCELLED' } })
    else if (stopped && order.status === 'PARTIALLY_PAID') {
      await tx.order.update({ where: { id: orderId }, data: { attention: 'ACCOUNT_DELETED' } })
      await recordSale(tx, { proposalId, orderId, actor: 'SYSTEM', action: 'attention' }, now)
      await alertAdmins(tx, now)
    }
    // Le groupe révélerait la période de grossesse
    await tx.order.update({ where: { id: orderId }, data: { cohortId: null } })
    if (proposalId) await tx.proposal.update({ where: { id: proposalId }, data: { cohortId: null, status: order.status === 'PENDING' ? 'CANCELLED' : undefined } })
    await tx.saleNotice.updateMany({ where: { OR: [{ orderId }, { proposalId }], sentAt: null, cancelledAt: null }, data: { cancelledAt: now } })
  }
  // Une proposition sans aucune commande n'a pas de valeur comptable
  await tx.proposal.deleteMany({ where: { orders: { none: {} }, call: { OR: [{ userId }, { email, userId: null }] } } })
}

/**
 * Supprime un compte avec ses données personnelles et de santé, et coupe ses sessions.
 * Les commandes restent, sans lien vers la personne : voir docs/points-juridiques.md.
 * Renvoie les appels et les rendez-vous à venir qui disparaissent, pour prévenir la doula : leur heure seulement.
 * Échoue sans rien supprimer pour une doula qui a encore des groupes, clientes, messages, appels ou rendez-vous.
 */
export async function deleteAccount(db: PrismaClient, redis: Redis, userId: string) {
  const rooms = await db.room.findMany({ where: { openedAt: { not: null }, endedAt: null, OR: [{ call: { userId } }, { appointment: { enrollment: { userId } } }] }, select: { name: true } })
  const recordings = await db.recording.findMany({ where: { motherId: userId }, select: { id: true } })
  const { email, freed } = await db.$transaction(async (tx) => {
    const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })
    await settlePendingInstallments(tx, { userId, email, now: new Date() })

    const freed = await tx.discoveryCall.findMany({
      where: { OR: [{ email, userId: null }, { userId }], status: 'BOOKED', startsAt: { gt: new Date() } },
      select: { startsAt: true, doula: { select: { id: true, email: true, firstName: true, timezone: true } } },
    })
    const booked = await tx.appointment.findMany({
      where: { enrollment: { userId }, status: 'SCHEDULED', startsAt: { gt: new Date() } },
      select: { startsAt: true, enrollment: { select: { doula: { select: { id: true, email: true, firstName: true, timezone: true } } } } },
    })
    // Un appel pris sans compte n'est relié à la personne que par son e-mail.
    await tx.discoveryCall.deleteMany({ where: { email, userId: null } })
    // Le reste suit par les règles de suppression du schéma.
    await tx.user.delete({ where: { id: userId } })
    await noteErasure(tx, userId)
    return { email, freed: [...freed.map(call => ({ ...call, isCall: true })), ...booked.map(({ startsAt, enrollment: { doula } }) => ({ startsAt, doula, isCall: false }))] }
  })
  // Un appel en cours s'arrête avec le compte. Service vidéo en panne : il n'y a plus d'appel
  if (rooms.length && hasRooms()) for (const { name } of rooms) await useRooms().close(name).catch(() => {})
  await eraseRecordingFiles(hasRooms() ? useRooms() : null, recordings.map(({ id }) => id))
  // Même si Redis échoue ici, readAuth() refuse une session dont le compte n'existe plus.
  await closeAllSessions(redis, userId)
  await cancelAllLogins(redis, email)
  await forgetWaiting(redis, userId)
  for (const name of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) await clearLimit(redis, name, userId)
  return freed
}

/** Seule façon de changer un rôle : toutes les sessions sont coupées. La base refuse de retirer le dernier administrateur actif. */
export async function changeRole(db: PrismaClient, redis: Redis, userId: string, role: UserRole): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { role, staffStatus: role === 'MOTHER' ? null : 'ACTIVE', ...role === 'MOTHER' ? {} : { termsVersion: null, termsAcceptedAt: null } } })
  await closeAllSessions(redis, userId)
}

/** Appelée seulement par « pnpm admin:create ». Une adresse déjà connue est refusée : un compte a un seul rôle. */
export function createAdmin(db: PrismaClient, { email, firstName }: { email: string, firstName: string }): Promise<string | null> {
  return db.$transaction(async (tx) => {
    const known = await tx.user.findUnique({ where: { email }, select: { id: true, role: true, staffStatus: true } })
    if (known && (known.role !== 'ADMIN' || known.staffStatus === 'ACTIVE')) return null
    const { id } = known
      ? await tx.user.update({ where: { id: known.id }, data: { staffStatus: 'ACTIVE' } })
      // Modifiables ensuite dans « Mon compte »
      : await tx.user.create({ data: { email, firstName, role: 'ADMIN', staffStatus: 'ACTIVE', country: 'CH', timezone: 'Europe/Zurich' } })
    await recordEvent(tx, { actorId: null, action: 'admin_created', targetId: id })
    return id
  })
}

/** Appelée seulement par « pnpm admin:disable ». Le dernier administrateur actif reste : la base le refuse aussi. */
export async function disableAdmin(db: PrismaClient, redis: Redis, email: string): Promise<'done' | 'unknown' | 'last'> {
  const result = await db.$transaction(async (tx) => {
    const admin = await tx.user.findFirst({ where: { email, role: 'ADMIN', staffStatus: 'ACTIVE' }, select: { id: true } })
    if (!admin) return null
    await tx.user.update({ where: { id: admin.id }, data: { staffStatus: 'DISABLED' } })
    await recordEvent(tx, { actorId: null, action: 'admin_disabled', targetId: admin.id })
    return admin.id
  }).catch((error: unknown) => {
    if (isLastAdmin(error)) return 'last' as const
    throw error
  })
  if (result === null) return 'unknown'
  if (result === 'last') return 'last'
  await closeAllSessions(redis, result)
  await cancelAllLogins(redis, email)
  return 'done'
}

const isLastAdmin = (error: unknown) => error instanceof Error && error.message.includes('last_active_admin')
