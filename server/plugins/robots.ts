import { getEnv } from '../utils/env'
import { isPublishable } from '../utils/publishable'
import { getRobotsTag } from '../utils/robots'

declare module 'h3' {
  interface H3EventContext {
    /** Adresse publique du site, lue dans la configuration : jamais dans l'en-tête Host, que n'importe qui peut écrire. */
    siteUrl?: string
  }
}

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    event.context.siteUrl = getEnv().APP_URL
    const tag = getRobotsTag(event.path, isPublishable())
    if (tag) setResponseHeader(event, 'X-Robots-Tag', tag)
  })
})
