import { getApiAccess, SIGNED_API } from '../utils/access'
import { getAuth, getIpMark, requireUser } from '../utils/auth'
import { getEnv } from '../utils/env'
import { isOriginAllowed } from '../utils/origin'
import { logSecurity } from '../utils/security-log'
import { requireTestPayment } from '../utils/test-payment'

export default defineEventHandler(async (event) => {
  // Les fichiers du site sont déjà servis à ce stade. Ni page ni réponse d'API n'est gardée en cache.
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const headers = { fetchSite: getRequestHeader(event, 'sec-fetch-site'), origin: getRequestHeader(event, 'origin') }
  const path = event.path.split('?')[0]!
  if (!SIGNED_API.includes(`${event.method} ${path}`) && !isOriginAllowed(event.method, headers, getEnv().APP_URL)) {
    logSecurity('origin_refused', { ip: getIpMark(event) })
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', data: { code: 'origin' } })
  }

  // La page du faux prestataire non plus n'existe pas ailleurs que sur cette machine
  if (path.toLowerCase().startsWith('/paiement-test')) requireTestPayment(event)

  event.context.getAuth = () => getAuth(event)

  const access = getApiAccess(event.method, path)
  if (access === 'full') await requireUser(event)
  if (access === 'partial' && !await getAuth(event)) await requireUser(event)
})
