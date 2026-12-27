import 'dotenv/config'
import { prepareContents } from '../server/utils/contents/start'
import { closePrisma, usePrisma } from '../server/utils/prisma'

/** « pnpm contents:prepare » : crée ce qui manque, les six modules et les 27 semaines en brouillon vide compris. Ne touche à rien d'existant. */
prepareContents(usePrisma())
  .then(result => console.log('Contenus prêts.', result ?? ''))
  .catch(() => {
    console.error('Échec : la base ne répond pas, ou ses migrations manquent (pnpm db:migrate).')
    process.exitCode = 1
  })
  .finally(closePrisma)
