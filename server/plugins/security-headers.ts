import { randomBytes } from 'node:crypto'
import { addNonce, buildCsp, securityHeaders } from '../utils/security-headers'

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
    if (nonce) setResponseHeader(event, 'Content-Security-Policy', buildCsp({ nonce, dev: import.meta.dev }))
  })
})
