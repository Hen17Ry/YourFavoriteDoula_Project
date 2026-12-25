import 'dotenv/config'
import { recordEvent } from '../server/utils/journal'
import { usePrisma, closePrisma } from '../server/utils/prisma'
import { closeRedis, useRedis } from '../server/utils/redis'
import { logSecurity } from '../server/utils/security-log'
import { resetTwoFactor } from '../server/utils/two-factor'

/**
 * Téléphone perdu et codes de secours épuisés : pnpm mfa:reset adresse@exemple.fr
 * Pour une doula, un administrateur peut aussi le faire depuis son espace. Pour un administrateur, c'est la seule façon.
 * À lancer seulement après avoir reconnu la personne de vive voix. Elle devra réactiver sa double
 * authentification à la connexion suivante.
 */
async function main(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase()
  if (!email) throw new Error('Usage : pnpm mfa:reset adresse@exemple.fr')

  const user = await usePrisma().user.findUnique({ where: { email }, select: { id: true, role: true } })
  if (!user) throw new Error('Aucun compte avec cette adresse.')
  const wasActive = await resetTwoFactor(usePrisma(), useRedis(), user.id)
  if (user.role !== 'MOTHER') await recordEvent(usePrisma(), { actorId: null, action: 'two_factor_reset', targetId: user.id })
  logSecurity('two_factor_reset', { userId: user.id })
  console.log(wasActive ? 'Double authentification retirée, sessions coupées.' : 'Aucune double authentification active. Sessions coupées.')
}

main()
  .catch((error: unknown) => {
    // Une erreur de Prisma peut contenir l'adresse : on n'affiche que nos propres messages.
    console.error(error instanceof Error && error.constructor === Error ? error.message : 'Échec : base ou Redis indisponible.')
    process.exitCode = 1
  })
  .finally(async () => {
    closeRedis()
    await closePrisma()
  })
