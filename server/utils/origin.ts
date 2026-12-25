const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS']

/**
 * Protection CSRF : une requête qui modifie des données doit venir de nos pages.
 * Le navigateur écrit ces en-têtes lui-même ; un autre site ne peut pas les changer.
 */
export function isOriginAllowed(method: string, headers: { fetchSite?: string, origin?: string }, appOrigin: string): boolean {
  if (SAFE_METHODS.includes(method)) return true
  if (headers.fetchSite) return headers.fetchSite === 'same-origin'
  return headers.origin === appOrigin
}
