import { randomBytes } from 'node:crypto'
import { readAlert } from '../utils/contents/published'
import { buildNumbersPage } from '../utils/offline-page'
import { usePrisma } from '../utils/prisma'
import { buildCsp } from '../utils/security-headers'

/** Les numéros d'urgence seuls, sans autre mot. Gardée par le service worker pour les moments sans connexion. */
export default defineEventHandler(async (event) => {
  const nonce = randomBytes(18).toString('base64')
  setResponseHeaders(event, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': buildCsp({ nonce }) })
  return buildNumbersPage(nonce, (await readAlert(usePrisma())).page)
})
