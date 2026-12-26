import { randomBytes } from 'node:crypto'
import { buildNumbersPage } from '../utils/offline-page'
import { buildCsp } from '../utils/security-headers'

/** Les numéros d'urgence seuls, sans autre mot. Gardée par le service worker pour les moments sans connexion. */
export default defineEventHandler((event) => {
  const nonce = randomBytes(18).toString('base64')
  setResponseHeaders(event, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': buildCsp({ nonce }) })
  return buildNumbersPage(nonce)
})
