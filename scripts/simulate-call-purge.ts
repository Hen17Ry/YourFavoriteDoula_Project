import 'dotenv/config'
import contents from '../i18n/contenus/fr.json'
import { countOldCalls, getRetentionDays } from '../server/utils/call-retention'
import { closePrisma, usePrisma } from '../server/utils/prisma'
import { getActiveRetention, readSettings } from '../server/utils/settings'

/** Combien d'appels la suppression automatique effacerait. N'efface rien : pnpm calls:simulate, ou pnpm calls:simulate 180 */
async function main(): Promise<void> {
  const asked = process.argv[2]
  const settings = await readSettings(usePrisma())
  const days = getRetentionDays(asked === undefined ? settings.callRetentionDays ?? contents.callRetentionDays.value : Number(asked))
  if (!days) throw new Error('Durée invalide : un nombre entier de jours, de 30 à 3650. Rien ne serait supprimé.')
  console.log(`Simulation, rien n'est supprimé. Durée : ${days} jours.`)
  console.log(`Appels qui seraient supprimés : ${await countOldCalls(usePrisma(), days)}`)
  console.log(getActiveRetention(settings) ? 'La suppression automatique est active.' : 'La suppression automatique est désactivée : durée à valider par un juriste.')
}

main()
  .catch((error: unknown) => {
    // Une erreur de Prisma peut contenir une donnée : on n'affiche que nos propres messages.
    console.error(error instanceof Error && error.constructor === Error ? error.message : 'Échec : base indisponible.')
    process.exitCode = 1
  })
  .finally(closePrisma)
