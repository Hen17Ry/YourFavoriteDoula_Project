import { getApiAccess } from '../utils/access'
import { getAuth, getIpMark, requireUser } from '../utils/auth'
import { getEnv } from '../utils/env'
import { isOriginAllowed } from '../utils/origin'
import { logSecurity } from '../utils/security-log'

export default defineEventHandler(async (event) => {
  // Les fichiers du site sont déjà servis à ce stade. Ni page ni réponse d'API n'est gardée en cache.
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const headers = { fetchSite: getRequestHeader(event, 'sec-fetch-site'), origin: getRequestHeader(event, 'origin') }
  if (!isOriginAllowed(event.method, headers, getEnv().APP_URL)) {
    logSecurity('origin_refused', { ip: getIpMark(event) })
    throw createError({ statusCode: 403, statusMessage: 'Forbidden', data: { code: 'origin' } })
  }

  event.context.getAuth = () => getAuth(event)

  const access = getApiAccess(event.method, event.path.split('?')[0]!)
  if (access === 'full') await requireUser(event)
  if (access === 'partial' && !await getAuth(event)) await requireUser(event)
})
