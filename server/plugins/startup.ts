import { getEnv } from '../utils/env'
import { checkMessageKeys, MessageKeyError } from '../utils/message-crypto'
import { closePrisma, usePrisma } from '../utils/prisma'
import { closeRedis } from '../utils/redis'
import { describeUncaught } from '../utils/uncaught'

export default defineNitroPlugin((nitroApp) => {
  // Refuse de démarrer si une variable d'environnement manque.
  try {
    getEnv()
  }
  catch (error) {
    console.error(error instanceof Error ? error.message : 'Configuration invalide')
    // En développement, Nuxt masque cette erreur : le message ci-dessus reste visible.
    if (import.meta.dev) throw error
    process.exit(1)
  }

  // Une clé qui ne correspond pas se voit dès le démarrage. Le site marche ; les messages répondent « indisponible ».
  void checkMessageKeys(usePrisma()).catch((error: unknown) => error instanceof MessageKeyError && console.error(error.message))

  // Nitro écrirait le message entier d'une erreur échappée d'une tâche en arrière-plan. Il installe les siens juste après.
  if (!import.meta.dev) {
    setImmediate(() => {
      for (const name of ['uncaughtException', 'unhandledRejection'] as const) {
        process.removeAllListeners(name)
        process.on(name, error => console.error(describeUncaught('site', error)))
      }
    })
  }

  nitroApp.hooks.hook('close', async () => {
    closeRedis()
    await closePrisma()
  })
})
