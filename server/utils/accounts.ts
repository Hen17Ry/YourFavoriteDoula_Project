import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient, UserRole } from '../../prisma/generated/client'
import { recordEvent } from './journal'
import { cancelAllLogins } from './login-requests'
import { clearLimit, LIMITS } from './rate-limit'
import { closeAllSessions } from './sessions'

/**
 * Étape 6A : un paiement en trois fois en cours se règle ici, avant toute suppression. Lever une erreur annule
 * tout ; arrêter l'abonnement Stripe se fait aussi ici. La règle n'est pas encore décidée : voir la question 5
 * de docs/points-juridiques.md. Aucun paiement n'existe avant l'étape 6A.
 */
async function settlePendingInstallments(_tx: Prisma.TransactionClient, _userId: string): Promise<void> {}

/**
 * Supprime un compte avec ses données personnelles et de santé, et coupe ses sessions.
 * Les commandes restent, sans lien vers la personne : voir docs/points-juridiques.md.
 * Renvoie les appels à venir qui disparaissent, pour prévenir la doula : leur heure seulement.
 * Échoue sans rien supprimer pour une doula qui a encore des groupes, clientes, messages, appels ou rendez-vous.
 */
export async function deleteAccount(db: PrismaClient, redis: Redis, userId: string) {
  const { email, freed } = await db.$transaction(async (tx) => {
    await settlePendingInstallments(tx, userId)
    const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })

    const freed = await tx.discoveryCall.findMany({
      where: { OR: [{ email }, { userId }], status: 'BOOKED', startsAt: { gt: new Date() } },
      select: { startsAt: true, doula: { select: { id: true, email: true, firstName: true, timezone: true } } },
    })
    // Un appel pris sans compte n'est relié à la personne que par son e-mail.
    await tx.discoveryCall.deleteMany({ where: { email } })
    // Le groupe révélerait la période de grossesse.
    await tx.order.updateMany({ where: { userId }, data: { cohortId: null } })
    // Le reste suit par les règles de suppression du schéma.
    await tx.user.delete({ where: { id: userId } })
    return { email, freed }
  })
  // Même si Redis échoue ici, readAuth() refuse une session dont le compte n'existe plus.
  await closeAllSessions(redis, userId)
  await cancelAllLogins(redis, email)
  for (const name of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) await clearLimit(redis, name, userId)
  return freed
}

/** Seule façon de changer un rôle : toutes les sessions sont coupées. La base refuse de retirer le dernier administrateur actif. */
export async function changeRole(db: PrismaClient, redis: Redis, userId: string, role: UserRole): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { role, staffStatus: role === 'MOTHER' ? null : 'ACTIVE' } })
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
