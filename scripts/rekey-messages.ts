import 'dotenv/config'
import { MessageKeyError, rekeyMessages } from '../server/utils/message-crypto'
import { closePrisma, usePrisma } from '../server/utils/prisma'

/** Changement de clé des messages : pnpm messages:rekey. Marche à suivre complète : docs/securite.md, « Messages ». */
try {
  const count = await rekeyMessages(usePrisma())
  console.info(`${count} texte(s) chiffré(s) (messages, plans, rendez-vous médicaux) avec la nouvelle clé. MESSAGE_KEY_OLD peut maintenant être vidée.`)
}
catch (error) {
  // Jamais l'erreur elle-même : elle pourrait contenir une donnée
  console.error(error instanceof MessageKeyError ? 'Certains textes utilisent une autre clé. Rien n\'a été changé pour eux. Vérifiez MESSAGE_KEY et MESSAGE_KEY_OLD.' : 'Le changement de clé s\'est arrêté. Relancez la commande : elle reprend où elle en était.')
  process.exitCode = 1
}
finally {
  await closePrisma()
}
