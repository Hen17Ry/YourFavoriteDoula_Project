/**
 * Tous les droits, une ligne par action. C'est la source du tableau de docs/securite.md : tests/unit/rights.spec.ts vérifie
 * qu'ils sont identiques, tests/e2e/rights.api.spec.ts essaie chaque case avec un vrai compte.
 *
 * `le sien` : seulement ses propres données. Celle d'une autre répond comme si elle n'existait pas.
 */
export type Right = 'oui' | 'non' | 'le sien'
export const PEOPLE = ['Sans compte', 'Mère', 'Doula', 'Administrateur', 'Relecteur'] as const
interface Line { what: string, who: readonly [Right, Right, Right, Right, Right], routes: string[] }

const ADMIN = ['non', 'non', 'non', 'oui', 'non'] as const, DOULA = ['non', 'non', 'le sien', 'non', 'non'] as const, REVIEWER = ['non', 'non', 'non', 'non', 'oui'] as const
const MOTHER = ['non', 'le sien', 'non', 'non', 'non'] as const, SELF = ['non', 'le sien', 'le sien', 'le sien', 'le sien'] as const
const ALL = ['oui', 'oui', 'oui', 'oui', 'oui'] as const, WRITERS = ['non', 'non', 'le sien', 'oui', 'non'] as const, PROGRAM = ['non', 'le sien', 'le sien', 'le sien', 'non'] as const

export const RIGHTS: Line[] = [
  { what: 'Voir les heures libres, et garder une heure 15 minutes le temps de confirmer son adresse', who: ALL, routes: ['GET /api/calls/slots', 'POST /api/calls/book'] },
  { what: 'Accepter une invitation avec son lien personnel', who: ALL, routes: ['POST /api/invitations/accept'] },
  { what: 'Se connecter, lire les prix et l\'adresse de contact, savoir si le site marche', who: ALL, routes: ['POST /api/auth/start', 'POST /api/auth/signup', 'POST /api/auth/code', 'POST /api/auth/link', 'GET /api/session', 'GET /api/site', 'GET /api/health'] },
  { what: 'Ouvrir, payer ou redemander une proposition avec son lien personnel', who: ALL, routes: ['POST /api/sales/open', 'POST /api/sales/start', 'POST /api/sales/renew'] },
  { what: 'Annoncer un paiement, avec la signature du prestataire', who: ALL, routes: ['POST /api/payments/notification'] },
  { what: 'Annoncer une adresse qui refuse un e-mail, avec la signature du service d\'envoi', who: ALL, routes: ['POST /api/mails/event'] },
  { what: 'Annoncer une arrivée ou un départ dans une salle, avec la signature du service vidéo', who: ALL, routes: ['POST /api/rooms/event'] },
  { what: 'Arrêter le message de la semaine, avec le lien de l\'e-mail', who: ALL, routes: ['POST /api/messages/unsubscribe'] },
  { what: 'Page de paiement « TEST », sur cette machine seulement', who: ALL, routes: ['POST /api/test-payment/open', 'POST /api/test-payment/act'] },
  { what: 'Se déconnecter', who: SELF, routes: ['POST /api/auth/logout', 'POST /api/auth/logout-all'] },
  { what: 'Voir et changer ses informations, son adresse et ses appareils', who: SELF, routes: ['GET /api/account', 'PUT /api/account/profile', 'POST /api/account/email', 'POST /api/account/email/confirm', 'POST /api/account/sessions/close', 'POST /api/account/sessions/close-others', 'POST /api/account/verify', 'POST /api/account/verify/start'] },
  { what: 'Retirer sa double authentification', who: MOTHER, routes: ['POST /api/mfa/disable'] },
  { what: 'Le menu de son espace : son prénom et combien de choses l\'attendent', who: SELF, routes: ['GET /api/space'] },
  { what: 'Sa liste « Pour commencer », et la masquer', who: PROGRAM, routes: ['GET /api/guide', 'POST /api/guide/hide'] },
  { what: 'Voir, confirmer, déplacer ou annuler son propre appel découverte', who: MOTHER, routes: ['GET /api/mother/call', 'POST /api/mother/call/confirm', 'POST /api/mother/call/move', 'POST /api/mother/call/cancel'] },
  { what: 'Entrer dans la salle de son propre appel, à l\'heure, et préparer ses questions', who: MOTHER, routes: ['GET /api/mother/room', 'POST /api/mother/room/enter', 'POST /api/mother/room/questions', 'PUT /api/mother/room/questions', 'POST /api/mother/room/questions/remove'] },
  { what: 'Accepter, refuser ou arrêter l\'enregistrement du son de son rendez-vous ; lister et effacer les siens', who: MOTHER, routes: ['POST /api/mother/room/recording', 'GET /api/mother/recordings', 'POST /api/mother/recordings/remove'] },
  { what: 'Écouter un enregistrement : la mère, les siens ; la doula, ceux faits avec une mère qu\'elle accompagne encore', who: ['non', 'le sien', 'le sien', 'non', 'non'], routes: ['GET /api/recordings/file'] },
  { what: 'Ouvrir sa propre proposition depuis son accueil', who: MOTHER, routes: ['POST /api/mother/open'] },
  { what: 'Son accueil, ses dates de grossesse et ses accords', who: MOTHER, routes: ['GET /api/mother/overview', 'PUT /api/account/journey', 'DELETE /api/account/journey', 'PUT /api/account/marketing'] },
  { what: 'Mettre son parcours en pause, choisir d\'être contactée ou non, et reprendre', who: MOTHER, routes: ['GET /api/mother/pause', 'POST /api/mother/pause', 'DELETE /api/mother/pause'] },
  { what: 'Activer ou arrêter les rappels sur son téléphone', who: ['non', 'le sien', 'le sien', 'non', 'non'], routes: ['POST /api/account/device', 'DELETE /api/account/device'] },
  { what: 'Choisir comment et quand recevoir le message de la semaine', who: MOTHER, routes: ['PUT /api/mother/weekly'] },
  { what: 'Ses achats, ses reçus et ses échéances', who: MOTHER, routes: ['GET /api/mother/purchases', 'POST /api/mother/purchases/pay'] },
  { what: 'Changer la carte de ses prochaines échéances', who: MOTHER, routes: ['POST /api/mother/purchases/card'] },
  { what: 'Lire les modules : la mère, ceux que son achat ouvre ; l\'équipe, tous', who: PROGRAM, routes: ['GET /api/program', 'GET /api/program/module', 'GET /api/program/media', 'GET /api/program/sheet', 'GET /api/program/captions', 'GET /api/program/file'] },
  { what: 'Garder sa place dans un module, le marquer terminé ou le rouvrir', who: MOTHER, routes: ['PUT /api/mother/program/progress', 'POST /api/mother/program/done'] },
  { what: 'Ses séances et ses rendez-vous, avec le lien visio à partir de 15 minutes avant', who: MOTHER, routes: ['GET /api/mother/agenda', 'GET /api/mother/agenda/slots', 'POST /api/mother/agenda/book', 'POST /api/mother/agenda/move', 'POST /api/mother/agenda/cancel'] },
  { what: 'Lire ses échanges, écrire à sa doula actuelle, corriger un message non lu', who: MOTHER, routes: ['GET /api/mother/messages', 'POST /api/mother/messages', 'PUT /api/mother/messages', 'POST /api/mother/messages/read'] },
  { what: 'Laisser sa doula actuelle lire les anciens échanges, ou retirer cet accord', who: MOTHER, routes: ['PUT /api/mother/messages/share'] },
  { what: 'Son carnet : plans, rendez-vous médicaux, rappels, feuille à imprimer', who: MOTHER, routes: ['GET /api/mother/notebook', 'POST /api/mother/notebook/consent', 'DELETE /api/mother/notebook/consent', 'GET /api/mother/notebook/plan', 'PUT /api/mother/notebook/answer', 'POST /api/mother/notebook/ask', 'POST /api/mother/notebook/remove', 'GET /api/mother/notebook/sheet', 'GET /api/mother/notebook/visits', 'POST /api/mother/notebook/visits', 'PUT /api/mother/notebook/visits', 'GET /api/mother/notebook/visits/detail', 'POST /api/mother/notebook/visits/carry', 'PUT /api/mother/notebook/visits/reminder'] },
  { what: 'Partager un plan ou un rendez-vous avec sa doula actuelle, ou arrêter', who: MOTHER, routes: ['PUT /api/mother/notebook/share'] },
  { what: 'Exporter ou supprimer son compte', who: MOTHER, routes: ['POST /api/account/export', 'POST /api/account/delete'] },
  { what: 'Voir, annuler et noter ses appels', who: DOULA, routes: ['GET /api/doula/overview', 'GET /api/doula/calls', 'POST /api/doula/calls/cancel', 'POST /api/doula/calls/mark', 'POST /api/doula/calls/unsuitable'] },
  { what: 'Proposer une offre après son propre appel, sans fixer de prix', who: DOULA, routes: ['GET /api/doula/sales/options', 'POST /api/doula/sales/send'] },
  { what: 'Régler ses horaires et son lien visio', who: DOULA, routes: ['POST /api/doula/setup', 'GET /api/doula/calendar', 'PUT /api/doula/calendar/hours', 'PUT /api/doula/calendar/settings', 'POST /api/doula/calendar/exceptions', 'POST /api/doula/calendar/exceptions/remove'] },
  { what: 'Voir ses clientes et ses groupes', who: DOULA, routes: ['GET /api/doula/clients', 'GET /api/doula/clients/detail', 'GET /api/doula/cohorts/detail'] },
  { what: 'Lire, sans rien changer, ce qu\'une cliente actuelle lui partage de son carnet', who: DOULA, routes: ['GET /api/doula/clients/notebook'] },
  { what: 'Voir, déplacer, annuler et noter les rendez-vous de ses clientes actuelles', who: DOULA, routes: ['GET /api/doula/agenda', 'GET /api/doula/agenda/slots', 'POST /api/doula/agenda/move', 'POST /api/doula/agenda/cancel', 'POST /api/doula/agenda/mark', 'POST /api/doula/agenda/reopen'] },
  { what: 'Ouvrir la salle de ses propres appels, couper un micro, faire sortir une mère, terminer', who: DOULA, routes: ['GET /api/doula/room', 'POST /api/doula/room/enter', 'POST /api/doula/room/guest', 'POST /api/doula/room/end'] },
  { what: 'Demander à enregistrer le son d\'un rendez-vous, l\'arrêter, lister ceux faits avec sa cliente actuelle', who: DOULA, routes: ['POST /api/doula/room/recording', 'GET /api/doula/recordings'] },
  { what: 'Déplacer ou annuler une séance de ses groupes', who: DOULA, routes: ['POST /api/doula/sessions/move', 'POST /api/doula/sessions/cancel'] },
  { what: 'Lire et écrire à ses clientes actuelles', who: DOULA, routes: ['GET /api/doula/messages', 'GET /api/doula/messages/thread', 'POST /api/doula/messages', 'POST /api/doula/messages/read', 'POST /api/doula/messages/settle'] },
  { what: 'Ses réponses types', who: DOULA, routes: ['GET /api/doula/messages/templates', 'POST /api/doula/messages/templates', 'PUT /api/doula/messages/templates', 'POST /api/doula/messages/templates/remove'] },
  { what: 'Demander de l\'aide à l\'administrateur, sans rien transmettre', who: DOULA, routes: ['POST /api/doula/help'] },
  { what: 'Voir combien de mères ont commencé ou fini chaque module, par cinq', who: ADMIN, routes: ['GET /api/admin/program'] },
  { what: 'Accueil et journal de l\'administration', who: ADMIN, routes: ['GET /api/admin/overview', 'GET /api/admin/journal'] },
  { what: 'Voir l\'équipe, inviter une doula, annuler une invitation', who: ADMIN, routes: ['GET /api/admin/doulas', 'GET /api/admin/doulas/detail', 'POST /api/admin/doulas/invite', 'POST /api/admin/doulas/cancel-invitation'] },
  { what: 'Réinitialiser la double authentification d\'une doula, arrêter son accès', who: ADMIN, routes: ['POST /api/admin/doulas/reset-factor', 'GET /api/admin/doulas/departure', 'POST /api/admin/doulas/disable'] },
  { what: 'Voir tous les appels, les confier ou les annuler', who: ADMIN, routes: ['GET /api/admin/calls', 'GET /api/admin/calls/options', 'POST /api/admin/calls/reassign', 'POST /api/admin/calls/cancel'] },
  { what: 'Confier une cliente et ses rendez-vous à une autre doula', who: ADMIN, routes: ['GET /api/admin/clients/appointments', 'POST /api/admin/clients/reassign'] },
  { what: 'Créer, modifier et effacer les groupes', who: ADMIN, routes: ['GET /api/admin/cohorts', 'POST /api/admin/cohorts', 'PUT /api/admin/cohorts', 'POST /api/admin/cohorts/remove'] },
  { what: 'Voir toutes les ventes, les exporter, renvoyer ou annuler une proposition', who: ADMIN, routes: ['GET /api/admin/sales', 'GET /api/admin/sales/detail', 'POST /api/admin/sales/export', 'POST /api/admin/sales/resend', 'POST /api/admin/sales/cancel'] },
  { what: 'Rembourser, régler une vente à traiter', who: ADMIN, routes: ['POST /api/admin/sales/refund', 'POST /api/admin/sales/resolve'] },
  { what: 'Fermer un accès après une contestation perdue', who: ADMIN, routes: ['POST /api/admin/sales/close-access'] },
  { what: 'Déplacer ou annuler une séance de groupe', who: ADMIN, routes: ['POST /api/admin/sessions/move', 'POST /api/admin/sessions/cancel'] },
  { what: 'Noter qu\'une doula inquiète a été jointe', who: ADMIN, routes: ['POST /api/admin/help/close'] },
  { what: 'Annuler les rendez-vous à venir d\'un accès suspendu', who: ADMIN, routes: ['POST /api/admin/sales/appointments'] },
  { what: 'Activer ou arrêter l\'effacement des anciens appels, et des anciens messages', who: ADMIN, routes: ['POST /api/admin/settings/retention', 'POST /api/admin/settings/message-retention'] },
  { what: 'Voir les mères : leur prénom, leur doula et leur formule', who: ADMIN, routes: ['GET /api/admin/mothers'] },
  { what: 'Chercher une personne, un groupe ou un texte', who: ADMIN, routes: ['POST /api/admin/search'] },
  { what: 'État du service', who: ADMIN, routes: ['GET /api/admin/service'] },
  { what: 'Changer les textes des e-mails', who: ADMIN, routes: ['GET /api/admin/mails', 'PUT /api/admin/mails'] },
  { what: 'Changer les offres et les réglages', who: ADMIN, routes: ['GET /api/admin/offers', 'PUT /api/admin/offers', 'GET /api/admin/settings', 'PUT /api/admin/settings'] },
  { what: 'Lire ce qui est publié : accueil, pages légales, numéros, articles, doulas', who: ALL, routes: ['GET /api/content/landing', 'GET /api/content/legal', 'GET /api/content/alert', 'GET /api/content/listening', 'GET /api/content/articles', 'GET /api/content/article', 'GET /api/content/doulas'] },
  { what: 'Lire et écrire un brouillon, l\'envoyer en relecture, son historique : l\'administrateur, tout sauf les profils ; la doula, le sien', who: WRITERS, routes: ['GET /api/contents/detail', 'PUT /api/contents/save', 'POST /api/contents/submit', 'GET /api/contents/versions', 'GET /api/contents/version', 'POST /api/contents/restore', 'POST /api/contents/resolve'] },
  { what: 'Envoyer une image, une vidéo, un audio ou une fiche pour ce contenu', who: WRITERS, routes: ['POST /api/files/start', 'GET /api/files/state', 'PUT /api/files/part', 'POST /api/files/finish'] },
  { what: 'Voir un brouillon ou un fichier avant sa publication : le relecteur, dans son domaine', who: ['non', 'non', 'le sien', 'oui', 'oui'], routes: ['GET /api/files/preview', 'GET /api/contents/preview'] },
  { what: 'La marche à suivre quand elle est inquiète', who: ['non', 'non', 'oui', 'non', 'non'], routes: ['GET /api/doula/texts'] },
  { what: 'Son profil public et l\'accord pour sa photo', who: DOULA, routes: ['GET /api/doula/profile', 'PUT /api/doula/profile/photo'] },
  { what: '« Avant de publier » et la liste des contenus', who: ADMIN, routes: ['GET /api/admin/publication', 'GET /api/admin/contents'] },
  { what: 'Publier une version approuvée, retirer un contenu, redemander une relecture', who: ADMIN, routes: ['POST /api/admin/contents/publish', 'POST /api/admin/contents/unpublish', 'POST /api/admin/contents/ask-again'] },
  { what: 'Vérifier le profil d\'une doula et son justificatif de formation', who: ADMIN, routes: ['POST /api/admin/contents/return', 'POST /api/admin/contents/training'] },
  { what: 'Créer un article, effacer un article jamais publié', who: ADMIN, routes: ['POST /api/admin/articles', 'POST /api/admin/articles/remove'] },
  { what: 'Inviter un relecteur, arrêter son accès', who: ADMIN, routes: ['GET /api/admin/reviewers', 'POST /api/admin/reviewers/invite', 'POST /api/admin/reviewers/disable'] },
  { what: 'Saisir, publier et retirer un avis, avec l\'accord écrit noté', who: ADMIN, routes: ['GET /api/admin/testimonials', 'POST /api/admin/testimonials', 'POST /api/admin/testimonials/publish', 'POST /api/admin/testimonials/remove'] },
  { what: 'Lire les textes de son domaine à relire, les commenter, demander une correction ou approuver', who: REVIEWER, routes: ['GET /api/reviewer/overview', 'GET /api/reviewer/content', 'POST /api/reviewer/comments', 'POST /api/reviewer/comments/remove', 'POST /api/reviewer/decide'] },
  { what: 'Son nom, sa qualité et l\'accord pour les montrer', who: ['non', 'non', 'non', 'non', 'le sien'], routes: ['PUT /api/reviewer/profile'] },
]

/** Pendant la connexion seulement : ni avant, ni après. Vérifié à part, dans auth.api.spec.ts. */
export const LOGIN_STEPS = ['POST /api/mfa/setup', 'POST /api/mfa/activate', 'POST /api/mfa/verify']

/** Ce que personne d'autre ne lit. */
export const PRIVATE_LINES = [
  ['Le texte des messages', 'non', 'le sien', 'ceux de ses clientes actuelles ; ceux d\'une doula d\'avant, seulement si la mère l\'accepte', 'non, jamais ; seulement combien attendent et depuis quand', 'non, jamais'],
  ['Plans et rendez-vous médicaux', 'non', 'le sien', 'seulement chaque élément que sa cliente actuelle lui partage, tant qu\'elle le partage', 'non, jamais, même pour aider', 'non, jamais'],
  ['Dates de grossesse', 'non', 'le sien', 'non', 'non, jamais', 'non, jamais'],
  ['Ce qu\'une mère a regardé, écouté, lu ou terminé', 'non', 'le sien', 'non, jamais', 'non, seulement des totaux', 'non, jamais'],
  ['Savoir qu\'un parcours est en pause', 'non', 'le sien', 'celui de ses clientes actuelles, et si elle peut leur écrire', '« ne pas relancer » sur la vente', 'non, jamais'],
  ['La raison d\'une pause', 'non', 'jamais demandée', 'jamais demandée', 'jamais demandée', 'non, jamais'],
  ['Se connecter à la place de quelqu\'un', 'non', 'non', 'non', 'non', 'non, jamais'],
]

export const buildRightsTable = () => [
  ['Action', ...PEOPLE], ['---', ...PEOPLE.map(() => '---')],
  ...RIGHTS.map(({ what, who }) => [what, ...who]), ...PRIVATE_LINES,
].map(cells => `| ${cells.join(' | ')} |`).join('\n')
