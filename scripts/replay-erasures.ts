import 'dotenv/config'
import { text } from 'node:stream/consumers'
import { replayErasures } from '../server/utils/erasures'
import { closePrisma, usePrisma } from '../server/utils/prisma'
import { closeRedis, useRedis } from '../server/utils/redis'

/** Sur le serveur, après « yfd restaurer » : refait les suppressions de comptes plus récentes que la sauvegarde. Un numéro par ligne, à l'entrée. */
async function main(): Promise<void> {
  const ids = (await text(process.stdin)).split('\n').map(line => line.trim()).filter(line => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(line))
  const { erased, absent, failed } = await replayErasures(usePrisma(), useRedis(), ids)
  console.log(`Suppressions de comptes : ${erased} refaites, ${absent} déjà absentes, ${failed} impossibles.`)
  if (failed) throw new Error('Des comptes supprimés sont revenus et n\'ont pas pu être retirés. Regardez docs/sauvegardes.md avant de rouvrir le site.')
}
main()
  .catch((error: unknown) => {
    console.error(error instanceof Error && error.constructor === Error ? error.message : 'Échec : base indisponible.')
    process.exitCode = 1
  })
  .finally(async () => {
    closeRedis()
    await closePrisma()
  })
