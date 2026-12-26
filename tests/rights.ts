/**
 * Tous les droits, une ligne par action. C'est la source du tableau de docs/securite.md : tests/unit/rights.spec.ts vérifie
 * qu'ils sont identiques, tests/e2e/rights.api.spec.ts essaie chaque case avec un vrai compte.
 *
 * `le sien` : seulement ses propres données. Celle d'une autre répond comme si elle n'existait pas.
 */
export type Right = 'oui' | 'non' | 'le sien'
export const PEOPLE = ['Sans compte', 'Mère', 'Doula', 'Administrateur'] as const
interface Line { what: string, who: readonly [Right, Right, Right, Right], routes: string[] }

const ADMIN = ['non', 'non', 'non', 'oui'] as const, DOULA = ['non', 'non', 'le sien', 'non'] as const
const MOTHER = ['non', 'le sien', 'non', 'non'] as const, SELF = ['non', 'le sien', 'le sien', 'le sien'] as const
const ALL = ['oui', 'oui', 'oui', 'oui'] as const

export const RIGHTS: Line[] = [
  { what: 'Voir les heures libres et réserver un appel', who: ALL, routes: ['GET /api/calls/slots', 'POST /api/calls/book'] },
  { what: 'Ouvrir, déplacer ou annuler un appel avec son lien personnel', who: ALL, routes: ['POST /api/calls/open', 'POST /api/calls/move', 'POST /api/calls/cancel'] },
  { what: 'Accepter une invitation avec son lien personnel', who: ALL, routes: ['POST /api/invitations/accept'] },
  { what: 'Se connecter, lire les prix et l\'adresse de contact, savoir si le site marche', who: ALL, routes: ['POST /api/auth/start', 'POST /api/auth/code', 'POST /api/auth/link', 'GET /api/session', 'GET /api/site', 'GET /api/health'] },
  { what: 'Ouvrir, payer ou redemander une proposition avec son lien personnel', who: ALL, routes: ['POST /api/sales/open', 'POST /api/sales/start', 'POST /api/sales/renew'] },
  { what: 'Annoncer un paiement, avec la signature du prestataire', who: ALL, routes: ['POST /api/payments/notification'] },
  { what: 'Page de paiement « TEST », sur cette machine seulement', who: ALL, routes: ['POST /api/test-payment/open', 'POST /api/test-payment/act'] },
  { what: 'Se déconnecter', who: SELF, routes: ['POST /api/auth/logout', 'POST /api/auth/logout-all'] },
  { what: 'Voir et changer ses informations, son adresse et ses appareils', who: SELF, routes: ['GET /api/account', 'PUT /api/account/profile', 'POST /api/account/email', 'POST /api/account/email/confirm', 'POST /api/account/sessions/close', 'POST /api/account/sessions/close-others', 'POST /api/account/verify', 'POST /api/account/verify/start'] },
  { what: 'Retirer sa double authentification', who: MOTHER, routes: ['POST /api/mfa/disable'] },
  { what: 'Son accueil, ses dates de grossesse et ses accords', who: MOTHER, routes: ['GET /api/mother/overview', 'PUT /api/account/journey', 'DELETE /api/account/journey', 'PUT /api/account/marketing'] },
  { what: 'Ses achats, ses reçus et ses échéances', who: MOTHER, routes: ['GET /api/mother/purchases', 'POST /api/mother/purchases/pay'] },
  { what: 'Lire les modules : la mère, ceux que son achat ouvre ; l\'équipe, tous', who: SELF, routes: ['GET /api/program', 'GET /api/program/module', 'GET /api/program/media', 'GET /api/program/sheet', 'GET /api/program/captions', 'GET /api/program/file'] },
  { what: 'Garder sa place dans un module, le marquer terminé ou le rouvrir', who: MOTHER, routes: ['PUT /api/mother/program/progress', 'POST /api/mother/program/done'] },
  { what: 'Exporter ou supprimer son compte', who: MOTHER, routes: ['POST /api/account/export', 'POST /api/account/delete'] },
  { what: 'Voir, annuler et noter ses appels', who: DOULA, routes: ['GET /api/doula/overview', 'GET /api/doula/calls', 'POST /api/doula/calls/cancel', 'POST /api/doula/calls/mark'] },
  { what: 'Proposer une offre après son propre appel, sans fixer de prix', who: DOULA, routes: ['GET /api/doula/sales/options', 'POST /api/doula/sales/send'] },
  { what: 'Régler ses horaires et son lien visio', who: DOULA, routes: ['POST /api/doula/setup', 'GET /api/doula/calendar', 'PUT /api/doula/calendar/hours', 'PUT /api/doula/calendar/settings', 'POST /api/doula/calendar/exceptions', 'POST /api/doula/calendar/exceptions/remove'] },
  { what: 'Voir ses clientes et ses groupes', who: DOULA, routes: ['GET /api/doula/clients', 'GET /api/doula/clients/detail', 'GET /api/doula/cohorts/detail'] },
  { what: 'Voir combien de mères ont commencé ou fini chaque module, par cinq', who: ADMIN, routes: ['GET /api/admin/program'] },
  { what: 'Accueil et journal de l\'administration', who: ADMIN, routes: ['GET /api/admin/overview', 'GET /api/admin/journal'] },
  { what: 'Voir l\'équipe, inviter une doula, annuler une invitation', who: ADMIN, routes: ['GET /api/admin/doulas', 'GET /api/admin/doulas/detail', 'POST /api/admin/doulas/invite', 'POST /api/admin/doulas/cancel-invitation'] },
  { what: 'Réinitialiser la double authentification d\'une doula, arrêter son accès', who: ADMIN, routes: ['POST /api/admin/doulas/reset-factor', 'GET /api/admin/doulas/departure', 'POST /api/admin/doulas/disable'] },
  { what: 'Voir tous les appels, les confier ou les annuler', who: ADMIN, routes: ['GET /api/admin/calls', 'GET /api/admin/calls/options', 'POST /api/admin/calls/reassign', 'POST /api/admin/calls/cancel'] },
  { what: 'Confier une cliente à une autre doula', who: ADMIN, routes: ['POST /api/admin/clients/reassign'] },
  { what: 'Créer, modifier et effacer les groupes', who: ADMIN, routes: ['GET /api/admin/cohorts', 'POST /api/admin/cohorts', 'PUT /api/admin/cohorts', 'POST /api/admin/cohorts/remove'] },
  { what: 'Voir toutes les ventes, les exporter, renvoyer ou annuler une proposition', who: ADMIN, routes: ['GET /api/admin/sales', 'GET /api/admin/sales/detail', 'POST /api/admin/sales/export', 'POST /api/admin/sales/resend', 'POST /api/admin/sales/cancel'] },
  { what: 'Rembourser, régler une vente à traiter', who: ADMIN, routes: ['POST /api/admin/sales/refund', 'POST /api/admin/sales/resolve'] },
  { what: 'Activer ou arrêter l\'effacement des anciens appels', who: ADMIN, routes: ['POST /api/admin/settings/retention'] },
  { what: 'Changer les offres et les réglages', who: ADMIN, routes: ['GET /api/admin/offers', 'PUT /api/admin/offers', 'GET /api/admin/settings', 'PUT /api/admin/settings'] },
]

/** Pendant la connexion seulement : ni avant, ni après. Vérifié à part, dans auth.api.spec.ts. */
export const LOGIN_STEPS = ['POST /api/mfa/setup', 'POST /api/mfa/activate', 'POST /api/mfa/verify']

/** Ce que personne d'autre ne lit. Aucune route n'existe encore pour ces données, sauf l'export de la mère. */
export const PRIVATE_LINES = [
  ['Messages, plans, notes et dates de grossesse', 'non', 'le sien, dans son export', 'non, avant l\'étape 8', 'non, jamais'],
  ['Ce qu\'une mère a regardé, écouté, lu ou terminé', 'non', 'le sien', 'non, jamais', 'non, seulement des totaux'],
  ['Se connecter à la place de quelqu\'un', 'non', 'non', 'non', 'non'],
]

export const buildRightsTable = () => [
  ['Action', ...PEOPLE], ['---', '---', '---', '---', '---'],
  ...RIGHTS.map(({ what, who }) => [what, ...who]), ...PRIVATE_LINES,
].map(cells => `| ${cells.join(' | ')} |`).join('\n')
