import type { PrismaClient } from '../../prisma/generated/client'

/**
 * Supprime un compte avec ses données personnelles et de santé.
 * Les commandes restent, sans lien vers la personne : voir docs/points-juridiques.md.
 * Échoue sans rien supprimer pour une doula qui a encore des groupes, appels ou rendez-vous.
 */
export async function deleteAccount(db: PrismaClient, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })

    // Un appel pris sans compte n'est relié à la personne que par son e-mail.
    await tx.discoveryCall.deleteMany({ where: { email } })
    // Le groupe révélerait la période de grossesse.
    await tx.order.updateMany({ where: { userId }, data: { cohortId: null } })
    // Le reste suit par les règles de suppression du schéma.
    await tx.user.delete({ where: { id: userId } })
  })
}
