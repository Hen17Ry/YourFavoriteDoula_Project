import 'dotenv/config'
import texts from '../i18n/pages/contenus.fr.json'
import { readPublication } from '../server/utils/contents/tasks'
import type { Who } from '../server/utils/contents/tasks'
import { closePrisma, usePrisma } from '../server/utils/prisma'
import { getCodeIssues } from './publication'
import { getCodeIssues as getBuiltIssues } from '../server/utils/publishable'

/** Sur le serveur, les textes provisoires laissés dans le code ont été relevés pendant la construction. « pnpm check:publication » : la page « Avant de publier » de l'administration, dans le terminal. Échoue tant qu'il reste quelque chose. */
async function main(): Promise<void> {
  const { tasks, progress, isReady } = await readPublication(usePrisma(), typeof __CODE_ISSUES__ === 'undefined' ? getCodeIssues() : getBuiltIssues())
  console.log(`Modules en ligne : ${progress.modules.done} sur ${progress.modules.total}. Messages de la semaine en ligne : ${progress.weekly.done} sur ${progress.weekly.total}.`)
  for (const who of Object.keys(texts.tasks.who) as Who[]) {
    const list = tasks.filter(task => task.who === who)
    if (list.length) console.log(`\n${texts.tasks.who[who]} (${list.filter(({ blocks }) => blocks).length})\n${list.map(({ name, detail, blocks }) => `  - ${name} : ${detail}${blocks ? '' : ' (n\'empêche pas la publication)'}`).join('\n')}`)
  }
  console.log(isReady ? '\nPublication possible.' : `\nPublication refusée : ${tasks.filter(({ blocks }) => blocks).length} points à régler. Le site reste en « noindex ».`)
  process.exitCode = isReady ? 0 : 1
}
main()
  .catch(() => {
    console.error('Publication refusée : la base ne répond pas.')
    process.exitCode = 1
  })
  .finally(closePrisma)
