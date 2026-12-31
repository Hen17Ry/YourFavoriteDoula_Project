import { randomBytes } from 'node:crypto'
import { isRoomPath } from '../../shared/utils/rooms'
import { getEnv } from '../utils/env'
import { addNonce, buildCsp, getPermissions, isVideoPath, securityHeaders } from '../utils/security-headers'

declare module 'h3' {
  interface H3EventContext {
    cspNonce?: string
  }
}

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    setResponseHeaders(event, { ...securityHeaders, 'Content-Security-Policy': buildCsp() })
  })

  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const nonce = randomBytes(18).toString('base64')
    event.context.cspNonce = nonce

    // Jamais html.body : un script injecté dans le contenu recevrait aussi le nonce.
    html.head = html.head.map(part => addNonce(part, nonce))
    html.bodyPrepend = html.bodyPrepend.map(part => addNonce(part, nonce))
    html.bodyAppend = html.bodyAppend.map(part => addNonce(part, nonce))
  })

  nitroApp.hooks.hook('render:response', (response, { event }) => {
    if (response.headers) delete response.headers['x-powered-by']
    const nonce = event.context.cspNonce
    if (!nonce) return
    const isRoom = isRoomPath(event.path) && getEnv().LIVEKIT_API_KEY
    setResponseHeader(event, 'Content-Security-Policy', buildCsp({ nonce, dev: import.meta.dev, room: isRoom ? getEnv().LIVEKIT_PUBLIC_URL : undefined, video: isVideoPath(event.path) && getEnv().MEDIA_PROVIDER === 'bunny' ? getEnv().BUNNY_HOST : undefined }))
    // Une page de connexion ou d'erreur servie à cette adresse ne reçoit rien
    if (isRoom && getResponseStatus(event) === 200) setResponseHeader(event, 'Permissions-Policy', getPermissions(event.path))
  })
})
