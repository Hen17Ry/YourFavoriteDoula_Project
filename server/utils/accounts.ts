import type { Redis } from 'ioredis'
import type { Prisma, PrismaClient, UserRole } from '../../prisma/generated/client'
import { cancelAllLogins } from './login-requests'
import { clearLimit, LIMITS } from './rate-limit'
import { closeAllSessions } from './sessions'

/**
 * Étape 6 : un paiement en trois fois en cours se règle ici, avant toute suppression. Lever une erreur annule
 * tout ; arrêter l'abonnement Stripe se fait aussi ici. La règle n'est pas encore décidée : voir la question 5
 * de docs/points-juridiques.md. Aucun paiement n'existe avant l'étape 6.
 */
async function settlePendingInstallments(_tx: Prisma.TransactionClient, _userId: string): Promise<void> {}

/**
 * Supprime un compte avec ses données personnelles et de santé, et coupe ses sessions.
 * Les commandes restent, sans lien vers la personne : voir docs/points-juridiques.md.
 * Échoue sans rien supprimer pour une doula qui a encore des groupes, appels ou rendez-vous.
 */
export async function deleteAccount(db: PrismaClient, redis: Redis, userId: string): Promise<void> {
  const email = await db.$transaction(async (tx) => {
    await settlePendingInstallments(tx, userId)
    const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })

    // Un appel pris sans compte n'est relié à la personne que par son e-mail.
    await tx.discoveryCall.deleteMany({ where: { email } })
    // Le groupe révélerait la période de grossesse.
    await tx.order.updateMany({ where: { userId }, data: { cohortId: null } })
    // Le reste suit par les règles de suppression du schéma.
    await tx.user.delete({ where: { id: userId } })
    return email
  })
  // Même si Redis échoue ici, readAuth() refuse une session dont le compte n'existe plus.
  await closeAllSessions(redis, userId)
  await cancelAllLogins(redis, email)
  for (const name of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) await clearLimit(redis, name, userId)
}

/** Seule façon de changer un rôle : toutes les sessions sont coupées. */
export async function changeRole(db: PrismaClient, redis: Redis, userId: string, role: UserRole): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { role } })
  await closeAllSessions(redis, userId)
}
