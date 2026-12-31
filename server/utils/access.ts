/**
 * Tout est privé par défaut. Seules ces routes s'ouvrent sans session complète.
 * Une route privée appelle en plus requireUser(), requireRole(), requireOwned(), requireSetup() ou requireStage() :
 * tests/unit/routes.spec.ts et tests/e2e/auth.api.spec.ts le vérifient pour chacune.
 */
export const PUBLIC_API = [
  'GET /api/health',
  'GET /api/session',
  'POST /api/auth/start',
  'POST /api/auth/signup',
  'POST /api/auth/code',
  'POST /api/auth/link',
  'GET /api/calls/slots',
  'POST /api/calls/book',
  // Protégée par le jeton de l'invitation, valable une seule fois
  'POST /api/invitations/accept',
  // Protégées par le jeton du lien personnel : requireProposalLink()
  'POST /api/sales/open',
  'POST /api/sales/start',
  'POST /api/sales/renew',
  // Protégée par la signature du prestataire de paiement
  'POST /api/payments/notification',
  // Protégée par la signature du service vidéo
  'POST /api/rooms/event',
  // Protégée par la signature du service d'e-mail
  'POST /api/mails/event',
  // Faux prestataire : répond 404 ailleurs que sur cette machine
  'POST /api/test-payment/open',
  'POST /api/test-payment/act',
  // Arrêt du message de la semaine : protégée par le jeton de l'e-mail
  'POST /api/messages/unsubscribe',
  // Prix, adresse de contact et durée de conservation, écrites sur les pages publiques
  'GET /api/site',
  // Contenus publiés : les mêmes mots que les pages publiques
  'GET /api/content/landing',
  'GET /api/content/legal',
  'GET /api/content/alert',
  'GET /api/content/listening',
  'GET /api/content/articles',
  'GET /api/content/article',
  'GET /api/content/doulas',
]

/** Appelées par un serveur, sans navigateur : une signature, ou le jeton de l'e-mail, remplace le contrôle de l'origine. */
export const SIGNED_API = ['POST /api/payments/notification', 'POST /api/rooms/event', 'POST /api/mails/event', 'POST /api/messages/unsubscribe']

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
