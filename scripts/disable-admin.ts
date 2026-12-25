import 'dotenv/config'
import { disableAdmin } from '../server/utils/accounts'
import { closePrisma, usePrisma } from '../server/utils/prisma'
import { closeRedis, useRedis } from '../server/utils/redis'
import { logSecurity } from '../server/utils/security-log'

/**
 * Coupe l'accès d'un administrateur : pnpm admin:disable adresse@exemple.fr
 * Le dernier administrateur actif ne peut pas être retiré.
 */
async function main(): Promise<void> {
  const email = process.argv[2]?.trim().toLowerCase()
  if (!email) throw new Error('Usage : pnpm admin:disable adresse@exemple.fr')
  const result = await disableAdmin(usePrisma(), useRedis(), email)
  if (result === 'unknown') throw new Error('Aucun administrateur actif avec cette adresse.')
  if (result === 'last') throw new Error('C\'est le dernier administrateur actif. Créez-en un autre avant de retirer celui-ci.')
  logSecurity('admin_disabled')
  console.log('Accès coupé, sessions fermées. Son passage reste dans le journal.')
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
