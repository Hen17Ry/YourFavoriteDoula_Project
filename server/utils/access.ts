/**
 * Tout est privé par défaut. Seules ces routes s'ouvrent sans session complète.
 * Une route privée appelle en plus requireUser(), requireRole(), requireOwned(), requireSetup() ou requireStage() :
 * tests/unit/routes.spec.ts et tests/e2e/auth.api.spec.ts le vérifient pour chacune.
 */
export const PUBLIC_API = [
  'GET /api/health',
  'GET /api/session',
  'POST /api/auth/start',
  'POST /api/auth/code',
  'POST /api/auth/link',
  'GET /api/calls/slots',
  'POST /api/calls/book',
  // Protégées par le jeton du lien personnel : requireCallLink()
  'POST /api/calls/open',
  'POST /api/calls/move',
  'POST /api/calls/cancel',
  // Protégée par le jeton de l'invitation, valable une seule fois
  'POST /api/invitations/accept',
  // Adresse de contact et durée de conservation, écrites sur les pages publiques
  'GET /api/site',
]

/** Ouvertes à une connexion arrêtée à la double authentification. */
export const PARTIAL_API = [
  'POST /api/auth/logout',
  'POST /api/mfa/setup',
  'POST /api/mfa/activate',
  'POST /api/mfa/verify',
]

export function getApiAccess(method: string, path: string): 'public' | 'partial' | 'full' | null {
  if (!/^\/+api(?:\/|$)/i.test(path)) return null
  const route = `${method === 'HEAD' ? 'GET' : method} ${path}`
  if (PUBLIC_API.includes(route)) return 'public'
  return PARTIAL_API.includes(route) ? 'partial' : 'full'
}
