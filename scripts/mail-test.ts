import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { getEnv } from '../server/utils/env'
import { toOutgoing } from '../server/utils/mail'
import { createResend, MailError } from '../server/utils/mail-provider'
import { buildTestMail } from '../server/utils/mail-templates'
import { closePrisma } from '../server/utils/prisma'

/**
 * Un seul vrai e-mail, par Resend : pnpm mail:essai adresse@exemple.fr
 * Même mise en page et même invitation jointe que les autres, sans rien lire ni écrire dans la base. La clé n'est jamais affichée.
 */
const HELP: Record<string, string> = {
  ENETWORK: 'Resend ne répond pas. Vérifiez la connexion à Internet, puis recommencez.',
  missing_api_key: 'La clé est absente ou mal copiée : RESEND_API_KEY dans .env.',
  restricted_api_key: 'Cette clé n\'a pas le droit d\'envoyer. Créez une clé « Sending access » pour envoi.yourfavouritedoula.com.',
  validation_error: 'Resend refuse. Le plus souvent : le domaine d\'envoi n\'est pas encore vérifié, ou l\'expéditeur (RESEND_FROM) est mal écrit.',
  daily_quota_exceeded: 'La limite du jour est atteinte chez Resend. Recommencez demain.',
  monthly_quota_exceeded: 'La limite du mois est atteinte chez Resend.',
}

async function main(): Promise<void> {
  const to = z.email().safeParse(process.argv[2]?.trim().toLowerCase()).data
  if (!to) throw new Error('Usage : pnpm mail:essai adresse@exemple.fr')
  const { RESEND_API_KEY, RESEND_FROM } = getEnv()
  if (!RESEND_API_KEY) throw new Error('RESEND_API_KEY est vide dans .env. Marche à suivre : docs/emails.md.')
  const { outgoing } = toOutgoing(buildTestMail(to), { from: RESEND_FROM, replyTo: null })
  await createResend({ key: RESEND_API_KEY })({ ...outgoing, key: randomUUID(), isRepeatable: true })
  console.log('Resend a accepté l\'e-mail. Regardez la boîte de réception, et aussi les indésirables.')
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof MailError ? HELP[error.code] ?? `Resend refuse l'envoi (${error.code}).` : error instanceof Error && error.constructor === Error ? error.message : 'Échec de l\'essai.')
    process.exitCode = 1
  })
  .finally(closePrisma)
