import { getEnv } from '../utils/env'
import { closePrisma } from '../utils/prisma'
import { closeRedis } from '../utils/redis'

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

  nitroApp.hooks.hook('close', async () => {
    closeRedis()
    await closePrisma()
  })
})
