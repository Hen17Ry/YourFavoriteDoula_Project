import 'dotenv/config'
import { z } from 'zod'
import { firstNameSchema } from '../shared/utils/calls'
import { createAdmin } from '../server/utils/accounts'
import { getEnv } from '../server/utils/env'
import { buildAdminInvitationMail } from '../server/utils/mail-templates'
import { sendNow } from '../server/utils/notify'
import { closePrisma, usePrisma } from '../server/utils/prisma'
import { logSecurity } from '../server/utils/security-log'

/**
 * Crée un administrateur : pnpm admin:create adresse@exemple.fr Prénom
 * C'est la seule façon d'en créer un. Il reçoit une invitation, se connecte avec cette adresse, et active sa double
 * authentification avant d'entrer.
 */
async function main(): Promise<void> {
  const usage = 'Usage : pnpm admin:create adresse@exemple.fr Prénom'
  const email = z.string().max(254).trim().toLowerCase().pipe(z.email()).safeParse(process.argv[2])
  const firstName = firstNameSchema.safeParse(process.argv.slice(3).join(' '))
  if (!email.success || !firstName.success) throw new Error(usage)

  const userId = await createAdmin(usePrisma(), { email: email.data, firstName: firstName.data })
  if (!userId) throw new Error('Cette adresse a déjà un compte. Un compte a un seul rôle : choisissez une autre adresse.')
  logSecurity('admin_created', { userId })
  // Sans e-mail, l'accès existe quand même : la page de connexion suffit
  const isSent = await sendNow('invitation', userId, buildAdminInvitationMail({ to: email.data, firstName: firstName.data, siteUrl: getEnv().APP_URL })).then(() => true, () => false)
  console.log(`Administrateur créé. ${isSent ? 'Son invitation est partie' : 'ATTENTION : son invitation n\'est pas partie. Donnez-lui l\'adresse de la page de connexion'}. La double authentification lui sera demandée tout de suite.`)
}

main()
  .catch((error: unknown) => {
    // Une erreur de Prisma peut contenir l'adresse : on n'affiche que nos propres messages.
    console.error(error instanceof Error && error.constructor === Error ? error.message : 'Échec : base indisponible.')
    process.exitCode = 1
  })
  .finally(closePrisma)
