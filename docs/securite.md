# Sécurité

Référence de sécurité du projet, vérifiée en ligne le 23 décembre 2026, puis le 25 décembre pour la connexion. Elle complète le cahier des
charges et s'applique à toutes les étapes.

**Sources officielles**

- [OWASP Top 10:2025](https://owasp.org/Top10/2025/)
- [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release), publié le 30 mai 2025,
  dernière version stable. Niveau visé : 2.
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) : la fiche utile est nommée dans
  chaque règle.

**Ce document ne prouve pas la sécurité du site.** « Testé » veut dire qu'un test automatique existe et
passe. « À faire » veut dire que rien n'est encore vérifié. Aucun audit extérieur n'a eu lieu.

Étape 12 : audit complet le 29 décembre 2026. Étape 12B : nouvelles interfaces, compte gratuit et textes des e-mails modifiables, le 30 décembre 2026. Étapes connues : 3A (ce document), 3E (connexion et droits), 3F (« Mon compte »), 4 (site public, relu le 25 décembre 2026), 5 (appel découverte), 5B (administrateur et doulas), 6A (vente et paiement simulé, relue le 26 décembre 2026), 6B (vrai prestataire), 7 (programme, relue le 26 décembre 2026), 8 (rendez-vous et messages), 9 (pause, message de la semaine, notifications, relue le 26 décembre 2026).
La liste complète est dans [plan.md](plan.md).

## 1. Les dix risques

Relevé de l'étape 12, le 29 décembre 2026 : code relu par un agent séparé, sans nos conclusions, puis chaque faille vérifiée.

| Risque | Ce qui protège | Preuve | Ce qui reste |
| --- | --- | --- | --- |
| **A01** Contrôle d'accès | Tout est refusé par défaut. Chaque requête filtre sur la propriétaire. | `rights.api.spec.ts` : chaque route, chaque rôle. `objects.api.spec.ts` : 56 routes attaquées avec le vrai identifiant d'une autre, 21 sans propriétaire avec leur raison écrite. Une route oubliée fait échouer `rights.spec.ts` | Rien de connu |
| **A02** Mauvaise configuration | Le site refuse de démarrer si un réglage est dangereux. En-têtes sur chaque réponse. | `env.spec.ts`, `security.spec.ts`, essai avec une configuration de serveur | Serveur, Caddy, Redis et base : étape 13 |
| **A03** Chaîne d'approvisionnement | Versions fixées, scripts d'installation bloqués, `pnpm audit:deps` | Commande lancée à chaque étape | Audit automatique, SBOM |
| **A04** Cryptographie | AES-256-GCM pour les messages, le carnet et la clé TOTP. Empreintes pour les jetons. | `message-key.spec.ts`, `notebook.spec.ts`. Restauration : textes lus avec la bonne clé, refusés avec une autre | Certificats et sauvegardes chiffrées : étape 13 |
| **A05** Injection | Prisma, schémas stricts, texte échappé, CSP avec nonce | `contents.api.spec.ts`, `follow.api.spec.ts`, `program.api.spec.ts`, `security.spec.ts` | Rien de connu |
| **A06** Conception | Règles dans la base, verrous, limites | `sales.spec.ts`, `calls.spec.ts`, `pause-payments.spec.ts` | Un robot avec plusieurs adresses IP peut encore gêner la réservation |
| **A07** Authentification | Lien et code à usage unique, double authentification de l'équipe | `login-requests.spec.ts`, `sessions.spec.ts`, `two-factor.spec.ts`, `attacks.api.spec.ts` | Facultative pour les mères |
| **A08** Intégrité | Événement signé, utilisable une fois, état relu chez le prestataire. Version exacte approuvée avant publication. | `sales.api.spec.ts`, `stripe.spec.ts`, `contents.spec.ts` | Contestation réelle jamais essayée |
| **A09** Journaux et alertes | Une ligne par événement, sans donnée personnelle | `safe-error.spec.ts`, `privacy.api.spec.ts` | **Aucune alerte.** Lieu et durée de garde à décider |
| **A10** Erreurs mal gérées | En cas de doute, refuser. Tout ou rien. | `outage.api.spec.ts` : Redis, PostgreSQL et e-mail coupés ou bloqués ; `mailer.spec.ts` : worker arrêté | Redémarrage automatique : étape 13 |

Le détail des 210 exigences de l'ASVS est dans [asvs.md](asvs.md).

## 2. Règles précises

### Contrôle d'accès
Fiches : Authorization, Insecure Direct Object Reference Prevention, Mass Assignment.

- Une route est privée, sauf si elle figure dans la liste écrite de `server/utils/access.ts`. Le contrôle
  est double : `server/middleware/2.access.ts` refuse tout le reste, et chaque route appelle elle-même
  `requireUser`, `requireRole`, `requireStage`, `requireSetup`, `requireOwned` ou `requireRecentLogin`.
- Une page dit qui peut l'ouvrir avec `definePageMeta({ access })`. Sans cette ligne, elle répond 404.
- La base est relue à chaque requête : rôle changé, compte supprimé ou double authentification retirée
  coupent l'accès, même si la modification n'est pas passée par le site.
- Le contrôle se fait dans le serveur, avant toute lecture. Masquer un bouton n'est pas une protection.
- La requête contient toujours l'identifiant de la session : `where: { id, userId: session.userId }`.
  Ne jamais lire la donnée puis comparer.
- Répondre 404, et non 403, pour la donnée d'une autre : son existence est déjà une information.
- La doula ne voit un plan ou une note que si la mère l'a partagé.
- Choisir les champs renvoyés avec `select`. Ne jamais renvoyer un objet Prisma entier.
- Les champs `role`, `userId` et les montants ne viennent jamais du navigateur.

### Tableau des droits
Source : `tests/rights.ts`. `tests/unit/rights.spec.ts` vérifie que ce tableau est identique et que chaque route y figure.
`tests/e2e/rights.api.spec.ts` essaie chaque case avec un vrai compte.

« Le sien » : seulement ses propres données. Celle d'une autre répond comme si elle n'existait pas.

| Action | Sans compte | Mère | Doula | Administrateur | Relecteur |
| --- | --- | --- | --- | --- | --- |
| Voir les heures libres, et garder une heure 15 minutes le temps de confirmer son adresse | oui | oui | oui | oui | oui |
| Accepter une invitation avec son lien personnel | oui | oui | oui | oui | oui |
| Se connecter, lire les prix et l'adresse de contact, savoir si le site marche | oui | oui | oui | oui | oui |
| Ouvrir, payer ou redemander une proposition avec son lien personnel | oui | oui | oui | oui | oui |
| Annoncer un paiement, avec la signature du prestataire | oui | oui | oui | oui | oui |
| Annoncer une adresse qui refuse un e-mail, avec la signature du service d'envoi | oui | oui | oui | oui | oui |
| Annoncer une arrivée ou un départ dans une salle, avec la signature du service vidéo | oui | oui | oui | oui | oui |
| Arrêter le message de la semaine, avec le lien de l'e-mail | oui | oui | oui | oui | oui |
| Page de paiement « TEST », sur cette machine seulement | oui | oui | oui | oui | oui |
| Se déconnecter | non | le sien | le sien | le sien | le sien |
| Voir et changer ses informations, son adresse et ses appareils | non | le sien | le sien | le sien | le sien |
| Retirer sa double authentification | non | le sien | non | non | non |
| Le menu de son espace : son prénom et combien de choses l'attendent | non | le sien | le sien | le sien | le sien |
| Sa liste « Pour commencer », et la masquer | non | le sien | le sien | le sien | non |
| Voir, confirmer, déplacer ou annuler son propre appel découverte | non | le sien | non | non | non |
| Entrer dans la salle de son propre appel, à l'heure, et préparer ses questions | non | le sien | non | non | non |
| Accepter, refuser ou arrêter l'enregistrement du son de son rendez-vous ; lister et effacer les siens | non | le sien | non | non | non |
| Écouter un enregistrement : la mère, les siens ; la doula, ceux faits avec une mère qu'elle accompagne encore | non | le sien | le sien | non | non |
| Ouvrir sa propre proposition depuis son accueil | non | le sien | non | non | non |
| Son accueil, ses dates de grossesse et ses accords | non | le sien | non | non | non |
| Mettre son parcours en pause, choisir d'être contactée ou non, et reprendre | non | le sien | non | non | non |
| Activer ou arrêter les rappels sur son téléphone | non | le sien | le sien | non | non |
| Choisir comment et quand recevoir le message de la semaine | non | le sien | non | non | non |
| Ses achats, ses reçus et ses échéances | non | le sien | non | non | non |
| Changer la carte de ses prochaines échéances | non | le sien | non | non | non |
| Lire les modules : la mère, ceux que son achat ouvre ; l'équipe, tous | non | le sien | le sien | le sien | non |
| Garder sa place dans un module, le marquer terminé ou le rouvrir | non | le sien | non | non | non |
| Ses séances et ses rendez-vous, avec le lien visio à partir de 15 minutes avant | non | le sien | non | non | non |
| Lire ses échanges, écrire à sa doula actuelle, corriger un message non lu | non | le sien | non | non | non |
| Laisser sa doula actuelle lire les anciens échanges, ou retirer cet accord | non | le sien | non | non | non |
| Son carnet : plans, rendez-vous médicaux, rappels, feuille à imprimer | non | le sien | non | non | non |
| Partager un plan ou un rendez-vous avec sa doula actuelle, ou arrêter | non | le sien | non | non | non |
| Exporter ou supprimer son compte | non | le sien | non | non | non |
| Voir, annuler et noter ses appels | non | non | le sien | non | non |
| Proposer une offre après son propre appel, sans fixer de prix | non | non | le sien | non | non |
| Régler ses horaires et son lien visio | non | non | le sien | non | non |
| Voir ses clientes et ses groupes | non | non | le sien | non | non |
| Lire, sans rien changer, ce qu'une cliente actuelle lui partage de son carnet | non | non | le sien | non | non |
| Voir, déplacer, annuler et noter les rendez-vous de ses clientes actuelles | non | non | le sien | non | non |
| Ouvrir la salle de ses propres appels, couper un micro, faire sortir une mère, terminer | non | non | le sien | non | non |
| Demander à enregistrer le son d'un rendez-vous, l'arrêter, lister ceux faits avec sa cliente actuelle | non | non | le sien | non | non |
| Déplacer ou annuler une séance de ses groupes | non | non | le sien | non | non |
| Lire et écrire à ses clientes actuelles | non | non | le sien | non | non |
| Ses réponses types | non | non | le sien | non | non |
| Demander de l'aide à l'administrateur, sans rien transmettre | non | non | le sien | non | non |
| Voir combien de mères ont commencé ou fini chaque module, par cinq | non | non | non | oui | non |
| Accueil et journal de l'administration | non | non | non | oui | non |
| Voir l'équipe, inviter une doula, annuler une invitation | non | non | non | oui | non |
| Réinitialiser la double authentification d'une doula, arrêter son accès | non | non | non | oui | non |
| Voir tous les appels, les confier ou les annuler | non | non | non | oui | non |
| Confier une cliente et ses rendez-vous à une autre doula | non | non | non | oui | non |
| Créer, modifier et effacer les groupes | non | non | non | oui | non |
| Voir toutes les ventes, les exporter, renvoyer ou annuler une proposition | non | non | non | oui | non |
| Rembourser, régler une vente à traiter | non | non | non | oui | non |
| Fermer un accès après une contestation perdue | non | non | non | oui | non |
| Déplacer ou annuler une séance de groupe | non | non | non | oui | non |
| Noter qu'une doula inquiète a été jointe | non | non | non | oui | non |
| Annuler les rendez-vous à venir d'un accès suspendu | non | non | non | oui | non |
| Activer ou arrêter l'effacement des anciens appels, et des anciens messages | non | non | non | oui | non |
| Voir les mères : leur prénom, leur doula et leur formule | non | non | non | oui | non |
| Chercher une personne, un groupe ou un texte | non | non | non | oui | non |
| État du service | non | non | non | oui | non |
| Changer les textes des e-mails | non | non | non | oui | non |
| Changer les offres et les réglages | non | non | non | oui | non |
| Lire ce qui est publié : accueil, pages légales, numéros, articles, doulas | oui | oui | oui | oui | oui |
| Lire et écrire un brouillon, l'envoyer en relecture, son historique : l'administrateur, tout sauf les profils ; la doula, le sien | non | non | le sien | oui | non |
| Envoyer une image, une vidéo, un audio ou une fiche pour ce contenu | non | non | le sien | oui | non |
| Voir un brouillon ou un fichier avant sa publication : le relecteur, dans son domaine | non | non | le sien | oui | oui |
| La marche à suivre quand elle est inquiète | non | non | oui | non | non |
| Son profil public et l'accord pour sa photo | non | non | le sien | non | non |
| « Avant de publier » et la liste des contenus | non | non | non | oui | non |
| Publier une version approuvée, retirer un contenu, redemander une relecture | non | non | non | oui | non |
| Vérifier le profil d'une doula et son justificatif de formation | non | non | non | oui | non |
| Créer un article, effacer un article jamais publié | non | non | non | oui | non |
| Inviter un relecteur, arrêter son accès | non | non | non | oui | non |
| Saisir, publier et retirer un avis, avec l'accord écrit noté | non | non | non | oui | non |
| Lire les textes de son domaine à relire, les commenter, demander une correction ou approuver | non | non | non | non | oui |
| Son nom, sa qualité et l'accord pour les montrer | non | non | non | non | le sien |
| Le texte des messages | non | le sien | ceux de ses clientes actuelles ; ceux d'une doula d'avant, seulement si la mère l'accepte | non, jamais ; seulement combien attendent et depuis quand | non, jamais |
| Plans et rendez-vous médicaux | non | le sien | seulement chaque élément que sa cliente actuelle lui partage, tant qu'elle le partage | non, jamais, même pour aider | non, jamais |
| Dates de grossesse | non | le sien | non | non, jamais | non, jamais |
| Ce qu'une mère a regardé, écouté, lu ou terminé | non | le sien | non, jamais | non, seulement des totaux | non, jamais |
| Savoir qu'un parcours est en pause | non | le sien | celui de ses clientes actuelles, et si elle peut leur écrire | « ne pas relancer » sur la vente | non, jamais |
| La raison d'une pause | non | jamais demandée | jamais demandée | jamais demandée | non, jamais |
| Se connecter à la place de quelqu'un | non | non | non | non | non, jamais |

### Tableau des envois automatiques

Chaque envoi demande son autorisation à `maySend()`, juste avant de partir. Ce tableau est écrit par `tests/sends.ts` et
comparé par `tests/unit/may-send.spec.ts`. Une doula ou l'administrateur, eux, reçoivent toujours les leurs.

<!-- envois -->
| Envoi | Pendant une pause | Lien « Ma situation a changé » |
| --- | --- | --- |
| Lien et code de connexion (`login`) | part | non |
| Lien et code pour confirmer un compte gratuit (`signup`) | part | non |
| Code pour confirmer son identité (`identity`) | part | non |
| Lien vers une nouvelle adresse (`email-change`) | part | non |
| Changement de sécurité du compte (`security-notice`) | part | non |
| Invitation d'une doula, d'un relecteur ou d'un administrateur (`invitation`) | part | non |
| Accès fermé, à une doula (`access-ended`) | part | non |
| Trop de réservations, à une doula (`call-limit`) | part | non |
| Heure libérée par une suppression de compte, à une doula (`hour-freed`) | part | non |
| Appel réservé (`call:BOOKED`) | part | oui |
| Appel déplacé (`call:MOVED`) | part | oui |
| Appel annulé (`call:CANCELLED`) | part | oui |
| Appel déjà prévu (`call:EXISTING`) | part | oui |
| Appel confié à une autre doula (`call:REASSIGNED`) | part | oui |
| Appel retiré, à l'ancienne doula (`call:HANDED_OVER`) | part | non |
| Rappel d'appel, la veille (`call:DAY_BEFORE`) | ne part pas | oui |
| Rappel d'appel, deux heures avant (`call:HOUR_BEFORE`) | ne part pas | oui |
| Rappel d'appel, dix minutes avant, sur le téléphone seulement (`call:SOON`) | ne part pas | oui |
| Après une absence à l'appel, sans reproche (`call:MISSED`) | ne part pas | oui |
| Le mot de la doula après l'appel (`call:FOLLOW_UP`) | ne part pas | oui |
| Une autre doula prend la suite (`account:DOULA_CHANGED`) | ne part pas | oui |
| Un message t'attend (`account:MESSAGE_WAITING`) | part seulement si elle accepte d'être contactée | oui |
| Cliente confiée, à une doula (`account:WORK_GIVEN`) | part | non |
| Cliente retirée, à une doula (`account:WORK_TAKEN`) | part | non |
| Vente à traiter, à l'administrateur (`account:SALE_ATTENTION`) | part | non |
| Paiement contesté, à l'administrateur (`account:SALE_DISPUTED`) | part | non |
| Demande d'aide, à l'administrateur (`account:HELP_ASKED`) | part | non |
| Une cliente est en pause, à sa doula (`account:CLIENT_PAUSED`) | part | non |
| Un texte à relire, aux relecteurs (`account:REVIEW_ASKED`) | part | non |
| Une relecture terminée, à l'équipe (`account:REVIEW_DONE`) | part | non |
| Relecture de plus d'un an, aux relecteurs et aux administrateurs (`account:REVIEW_OLD`) | part | non |
| Nouvelle personne invitée à relire, aux administrateurs (`account:REVIEWER_ADDED`) | part | non |
| Limite d'envoi bientôt atteinte, aux administrateurs (`account:MAIL_LIMIT`) | part | non |
| Proposition (`sale:PROPOSAL`) | ne part pas | oui |
| Paiement confirmé, espace ouvert (`sale:WELCOME`) | part | oui |
| Reçu (`sale:RECEIPT`) | part | oui |
| Remboursement (`sale:REFUNDED`) | part | oui |
| Paiement reçu, accès bloqué (`sale:PROBLEM`) | part | oui |
| Prélèvement annoncé (`sale:INSTALLMENT_SOON`) | ne part pas | oui |
| Prélèvement refusé (`sale:INSTALLMENT_FAILED`) | ne part pas | oui |
| Prélèvement à confirmer par la mère (`sale:INSTALLMENT_CONFIRM`) | ne part pas | oui |
| Premier rappel de paiement (`sale:REMINDER_ONE`) | ne part pas | oui |
| Second rappel de paiement (`sale:REMINDER_TWO`) | ne part pas | oui |
| Programme suspendu (`sale:SUSPENDED`) | ne part pas | oui |
| Rendez-vous réservé (`appointment:BOOKED`) | part | oui |
| Rendez-vous déplacé (`appointment:MOVED`) | part | oui |
| Rendez-vous annulé (`appointment:CANCELLED`) | part | oui |
| Rappel de rendez-vous, la veille (`appointment:DAY_BEFORE`) | ne part pas | oui |
| Rappel de rendez-vous, deux heures avant (`appointment:HOUR_BEFORE`) | ne part pas | oui |
| Rappel de rendez-vous, dix minutes avant, sur le téléphone seulement (`appointment:SOON`) | ne part pas | oui |
| Après une absence à un rendez-vous, sans reproche (`appointment:MISSED`) | ne part pas | oui |
| Rendez-vous retiré, à l'ancienne doula (`appointment:HANDED_OVER`) | part | non |
| Séance de groupe ajoutée (`session:BOOKED`) | ne part pas | oui |
| Séance de groupe déplacée (`session:MOVED`) | ne part pas | oui |
| Séance de groupe annulée (`session:CANCELLED`) | ne part pas | oui |
| Rappel de séance, la veille (`session:DAY_BEFORE`) | ne part pas | oui |
| Rappel de séance, deux heures avant (`session:HOUR_BEFORE`) | ne part pas | oui |
| Rappel de séance, dix minutes avant, sur le téléphone seulement (`session:SOON`) | ne part pas | oui |
| Message de la semaine, par e-mail ou notification, et invitation après la date prévue (`weekly`) | ne part pas | oui |
| Rappel qu'elle a demandé, par e-mail ou notification, sans dire de quoi (`visit-reminder`) | ne part pas | oui |

### Connexion
Fiches : Authentication, Forgot Password, Credential Stuffing Prevention. Code :
`server/utils/login-requests.ts`, `server/utils/rate-limit.ts`.

- Un e-mail contient un lien (jeton de 32 octets) et un code à 6 chiffres, valables 10 minutes. Une
  opération atomique dans Redis garantit que l'un ou l'autre ne sert qu'une fois.
- Redis ne garde que des empreintes : SHA-256 pour le jeton, HMAC avec clé secrète pour le code, l'e-mail
  et l'adresse IP. L'empreinte du code contient celle du navigateur qui l'a demandé.
- Un compte inconnu suit le même chemin, avec une demande vide. La réponse part avant la recherche du
  compte, et l'e-mail part après une attente aléatoire de 0,1 à 1 seconde.
- Ouvrir le lien ne connecte pas : une page affiche un bouton. Le jeton est après `#`, retiré de
  l'adresse dès la lecture, puis envoyé dans le corps d'une requête POST.

| Limite | Valeur | Ensuite |
| --- | --- | --- |
| Demandes valables en même temps, par compte | 3 | Aucun nouvel e-mail, la réponse ne change pas |
| Délai entre deux e-mails, tant qu'un lien est valable | 30 s, 2, 5, puis 10 min | Pareil |
| Codes faux par demande | 5 | Le code est bloqué, le lien marche encore |
| Codes faux par compte et par jour | 20 | Seul le lien marche |
| Demandes par adresse IP | 20 | Attente de 1 min, doublée à chaque essai, 1 h au plus |
| Codes et liens envoyés par adresse IP | 60 | Pareil |
| Comptes gratuits demandés par adresse IP | 10 | Attente de 5 min, doublée à chaque essai, 1 h au plus |
| Double authentification, par compte | 5 | Pareil |

- Cinq codes faux ne bloquent jamais le lien : sinon, un inconnu pourrait annuler les liens d'une mère.
- L'adresse d'un proxy n'est lue que si ce proxy figure dans `TRUSTED_PROXIES`. Une box IPv6 compte pour
  une seule adresse (`/64`).

#### Compte gratuit

Code : `server/utils/signup.ts`, `server/api/auth/signup.post.ts`. Tests : `signup.api.spec.ts`, `spaces.spec.ts`.

- Seul le rôle `MOTHER` s'ouvre ainsi. Un champ en plus, comme `role`, est refusé. Doula, relecteur et administrateur : sur invitation, avec double authentification.
- Rien n'est écrit dans la base avant la confirmation de l'adresse. L'e-mail, le prénom, le fuseau et la version des textes attendent dix minutes au plus dans
  Redis, à la place d'un identifiant de compte. Le code et le lien suivent le même chemin qu'une connexion : mêmes limites, même usage unique.
- **Adresse déjà connue :** même réponse, même cookie, même suite d'écrans, durée comparable. L'e-mail seul dit qu'un compte existe et propose d'entrer. Le prénom
  écrit par un inconnu n'y figure jamais.
- Adresse d'une doula arrêtée : même réponse à l'écran, aucun e-mail.
- Le compte ouvert retrouve un appel réservé avec la même adresse, puisqu'elle vient d'être confirmée. Il ne donne aucun contenu payant.
- Un champ piège, invisible, répond comme les autres sans rien envoyer.

### Sessions
Fiche : Session Management. Code : `server/utils/sessions.ts`.

- Identifiant aléatoire de 256 bits. Redis ne garde que son empreinte SHA-256.
- Cookie `__Host-session` avec `HttpOnly`, `Secure`, `SameSite=Lax` et `Path=/`. `Lax` est nécessaire
  pour ouvrir le site depuis un e-mail en restant connectée. En développement, sans HTTPS, le cookie n'a
  ni préfixe ni `Secure`.
- Nouvel identifiant à la connexion et après la double authentification. L'ancien est supprimé.
- Mère : 30 jours sans activité, 90 jours au plus. Doula et admin : 1 heure sans activité, 12 heures au
  plus. Avant la double authentification : 15 minutes, sans aucun accès.
- Aucun jeton dans `localStorage` ou `sessionStorage`. Aucune page ni réponse d'API gardée en cache.
- Changer un rôle avec `changeRole()`, supprimer un compte avec `deleteAccount()` : les deux coupent les
  sessions.
- Une action sensible demande une connexion de moins de 10 minutes : `requireRecentLogin()`.
- Redis ne supprime rien quand sa mémoire est pleine (`noeviction`) : il refuse d'écrire, et la connexion
  répond 503.

### Double authentification
Fiche : Multifactor Authentication. Code : `server/utils/two-factor.ts`.

- Obligatoire pour `DOULA` et `ADMIN`, qui ne peuvent pas la retirer. Au choix pour une mère, dans « Mon compte ».
- L'activation affiche un QR code et la même clé en texte, pour une application sur ordinateur. La clé ne
  s'affiche que là : jamais dans le HTML envoyé par le serveur, dans le journal, ni après l'activation.
- Activer coupe les autres appareils, entrés sans ce second facteur. Désactiver demande une vérification
  récente et un code.
- Il n'existe aucun contournement, même en développement.
- Le secret est chiffré (AES-256-GCM) avec `TOTP_KEY`, et lié au compte. Perdre cette clé oblige à refaire
  l'activation de tout le monde.
- Un code ne sert qu'une fois. Le code en cours et le précédent sont acceptés, jamais le suivant.
- Dix codes de secours, montrés une fois, gardés sous forme d'empreintes `scrypt`.
- Téléphone perdu et plus de codes : `pnpm mfa:reset adresse`, sur le serveur. Aucune route web ne le fait.
  Vérifier l'identité de la personne par un autre moyen que l'e-mail avant de lancer cette commande.
- **La première activation ne dépend que de la boîte e-mail.** Inviter la doula quand elle est disponible, et activer son
  application dans la foulée. Même chose après une réinitialisation.

### « Mon compte »
Fiches : Authentication, User Privacy Protection. Code : `server/api/account/`, `server/utils/account.ts`,
`identity.ts` et `export.ts`.

- Le compte est toujours celui de la session. Aucune route n'accepte un identifiant de compte, et un champ
  en trop fait refuser toute la requête.
- **Actions sensibles :** changer d'adresse, activer ou désactiver l'application, exporter, supprimer.
  Elles demandent une preuve de moins de 10 minutes : le code de l'application si elle est active, sinon un
  code envoyé par e-mail, lié à cette session. La preuve change l'identifiant de session, sans prolonger sa
  durée totale.
- **Changement d'adresse :** le lien va à la nouvelle adresse et ne marche que dans une session du même
  compte. Sinon, une faute de frappe donnerait le compte à une inconnue. Une adresse déjà prise donne la
  même réponse ; aucun e-mail ne part. Ensuite : anciens liens de connexion annulés, autres sessions
  coupées, ancienne adresse prévenue.
- **Accord :** sans lui, la date est refusée par le serveur. Le retrait efface les dates et les envois
  hebdomadaires, et garde l'historique des accords.
- **Export :** créé dans la réponse, ni stocké ni envoyé par e-mail. Chaque champ est choisi à la main.
- **Appareils :** type approximatif et dernière activité. Ni adresse IP, ni position, ni nom du navigateur.
- **E-mails d'information :** adresse changée, application activée ou désactivée, code de secours utilisé.
  Ils ne contiennent aucun lien, pour ne pas servir de modèle à un faux message.

| Limite, par compte | Valeur | Ensuite |
| --- | --- | --- |
| Codes de vérification envoyés | 5 | Attente de 1 min, doublée à chaque essai, 1 h au plus |
| Codes de vérification essayés | 10, et 5 par code | Pareil |
| Changements d'adresse demandés | 5 | Attente de 5 min, doublée |
| Confirmations d'adresse | 10 | Attente de 1 min, doublée |
| Exports, suppressions | 5 chacun | Pareil |
| Enregistrements ordinaires | 60 par heure | Pareil |

### Chiffrement
Fiches : Cryptographic Storage, Transport Layer Security, Key Management.

- TLS 1.2 au minimum, 1.3 de préférence, géré par Caddy. HTTP redirigé vers HTTPS.
- `node:crypto` seulement. Jamais d'algorithme écrit à la main, ni MD5, ni SHA-1.
- Sauvegardes chiffrées avant de quitter le serveur. La clé n'est pas gardée au même endroit.
- Les clés, toutes de 256 bits, dans `.env` seulement :

| Clé | Rôle | La changer |
| --- | --- | --- |
| `AUTH_KEY` | Empreintes des codes, e-mails et adresses IP (HMAC-SHA-256) | Les codes en cours et les limites repartent de zéro |
| `TOTP_KEY` | Clé des applications de codes (AES-256-GCM) | Chaque personne réactive ses codes |
| `MESSAGE_KEY` | Messages et carnet (AES-256-GCM) | `pnpm messages:rekey`, sans perte |
| `PUSH_KEY` | Signature des notifications (P-256) | Chaque appareil se réinscrit |

- Où les garder, séparées des sauvegardes : [pret-pour-deploiement.md](pret-pour-deploiement.md), « Où garder les clés ».
- Messages chiffrés dans la base depuis l'étape 8, voir « Messages ». Plans et rendez-vous médicaux depuis l'étape 11, voir « Mon carnet ».

### Injections et XSS
Fiches : Injection Prevention, Input Validation, Cross Site Scripting Prevention.

- Toute entrée passe par un schéma Zod : type, longueur maximale, valeurs permises. Les champs inconnus
  sont refusés avec `z.strictObject`.
- Requêtes par Prisma ou `$queryRaw` avec un gabarit étiqueté. `$queryRawUnsafe` et
  `$executeRawUnsafe` sont interdits.
- `v-html` est interdit pour tout contenu venu de la base. Si les articles l'exigent, les nettoyer
  d'abord avec une bibliothèque reconnue.
- Une adresse saisie doit commencer par `https:`, pour écarter `javascript:`.

### CSRF
Fiche : Cross-Site Request Forgery Prevention.

- Aucune modification par une requête GET.
- Pour POST, PUT, PATCH et DELETE : refuser si `Sec-Fetch-Site` n'est pas `same-origin`. Si l'en-tête
  manque, vérifier que `Origin` est bien notre adresse. Si les deux manquent, refuser.
- Seule exception : les webhooks, protégés par leur signature.
- Aucun en-tête CORS : personne d'autre n'appelle cette API.

### SSRF
Fiche : Server Side Request Forgery Prevention.

- Le serveur n'appelle que des services écrits dans le code : Stripe, l'e-mail, la vidéo, l'agenda.
- Il n'appelle jamais une adresse fournie par une utilisatrice.
- Chaque appel a un délai maximal et ne suit pas les redirections.

### Envoi de fichiers
Fiche : File Upload.

Code : `server/utils/files/`, `server/api/files/`.

- **Qui envoie :** l'administrateur pour un contenu, une doula pour son profil. Ni mère, ni relecteur. Partout ailleurs, un corps de plus de 100 Ko est refusé.
- **Vrai type :** lu dans les premiers octets, jamais dans le nom ni dans l'en-tête. JPEG, PNG, WebP, MP4, WebM, MP3, M4A et PDF. Ni SVG, ni HTML, ni GIF. Un fichier refusé est effacé.
- **Images :** recréées à partir de leurs points, en WebP. Position GPS, appareil, date et tout ajout caché disparaissent avec l'original. Une image géante est refusée avant d'être ouverte.
- **Vidéos :** le lieu écrit par un téléphone est remplacé par des zéros. **PDF :** scripts, formulaires, fichiers cachés et programmes à lancer sont cherchés aussi dans les parties
  compressées et sous un nom déguisé. Ce n'est pas un antivirus.
- **Stockage :** dossier `FILES_DIR`, hors de `public/`, refusé au démarrage s'il y est. Noms de 128 bits tirés au hasard. À mettre dans la sauvegarde avec la base.
- **Écart avec la règle de l'étape 3A** (« un autre domaine ») : les images approuvées sont servies par le site, sous `/medias/`. Seul du WebP recréé par le serveur y sort, avec un type
  fixe et `nosniff` : aucun octet choisi par la personne qui envoie. Les vidéos et les PDF passent par des routes privées. Les vidéos quitteront le site à l'étape 13, avec Bunny.
- **Avant publication :** un fichier se lit seulement par `/api/files/preview`, avec les droits du texte qui le porte. Son adresse publique répond 404, même devinée.
- **Coupure :** morceaux numérotés ; un trou ou un octet de trop est refusé. Un envoi abandonné s'efface après un jour.

### Contenus et relecture
Fiches : Authorization, Cross Site Scripting Prevention, Logging. Code : `server/utils/contents/`, `server/utils/reviewers.ts`.

- **La règle tient dans la base :** un déclencheur refuse de publier un texte de santé ou juridique sans l'approbation de **cette version exacte**, par un relecteur du domaine qui n'en a rien écrit.
  Écrire l'approbation à la main dans la base avec un autre rôle ne suffit pas. Une version et une relecture ne se modifient jamais.
- **Une virgule :** l'approbation porte sur une version figée. Le moindre changement refait un brouillon ; l'ancienne version reste en ligne.
- **Auteurs :** toute personne qui a touché au texte reste sur la liste, même après un changement de rôle. Aucune ne peut l'approuver.
- **Relecteur :** il voit les textes envoyés de son domaine, rien d'autre. Double authentification obligatoire. Il ne modifie rien.
- **Compte d'administrateur volé :** le voleur pourrait inviter un complice relecteur. Tous les administrateurs reçoivent alors un e-mail, et rien ne se publie sur la parole d'une personne arrivée
  depuis moins d'un jour. Inviter, publier, retirer et cocher « justificatif vu » demandent une vérification récente et vont dans le journal.
- **Texte :** des blocs, jamais du HTML. Caractères invisibles retirés à l'enregistrement, liens limités à https, e-mail, téléphone et pages du site, vérifiés à l'enregistrement **et** à
  l'affichage. Une balise s'affiche comme du texte.
- **Numéros d'urgence :** vides, mal formés ou différents du lien d'appel, ils ne partent même pas en relecture. Ils ne se retirent pas. Base en panne : la dernière version approuvée, en
  mémoire, puis sur le disque, puis celle du code, marquée « pas encore relue ».
- **Profil d'une doula :** elle l'écrit, l'administrateur le vérifie. Titre médical refusé sans justificatif. Accord de photo retiré ou accès arrêté : profil et image disparaissent aussitôt.
- **Deux personnes sur un texte :** un numéro de révision empêche d'écraser. Les deux textes restent dans l'historique.

### En-têtes et CSP
Fiches : HTTP Headers, Content Security Policy. Code : `server/utils/security-headers.ts`.

- Chaque réponse porte les en-têtes de sécurité, y compris les fichiers, l'API et les erreurs.
- Scripts : fichiers du site, ou balise portant le nonce de la page. Ni `unsafe-inline`, ni `unsafe-eval`.
- Le nonce change à chaque page. Il n'est ajouté qu'aux balises de Nuxt, jamais au contenu de la page.
  C'est pour cela que `nuxt-security` n'est pas utilisé : la version 2.7.0 marque aussi les scripts du
  contenu, donc un script injecté.
- `strict-dynamic` est écarté : il laisse un script autorisé insérer du code en ligne.
- Les attributs `style=""` restent permis, car Nuxt en produit. Ils n'exécutent pas de code.
- Une page avec nonce ne doit jamais être mise en cache par un serveur ni générée à l'avance.
- Un nouveau service (vidéo, Stripe) s'ajoute par son domaine exact, avec un test.

### Pages publiques
Code : `usePublicPage.ts`, `server/utils/robots.ts`, `shared/utils/public-pages.ts`.

- Une page publique ne lit aucun paramètre, sauf `?qualite=` sur l'accueil : trois valeurs connues, le reste est ignoré.
- L'adresse du site vient de `APP_URL`, jamais d'un en-tête.
- Tout est « noindex » par défaut. Seules les pages de `PUBLIC_PAGES` peuvent en sortir, et seulement si `pnpm check:publication`
  réussissait au moment du build.
- `/signes-alerte` n'a qu'un petit script, avec nonce. Le pays choisi n'est ni envoyé ni enregistré.

### Appel découverte
Code : `server/utils/calls.ts`, `holds.ts`, `confirm-address.ts`, `call-confirmed.ts`, `slots.ts`, `call-notices.ts`, `worker/`.

- L'API publique ne renvoie que des heures libres. L'heure reçue du navigateur doit être un des créneaux recalculés au moment de réserver.
- Deux réservations au même moment : un verrou par doula, puis une contrainte de la base, commune aux appels, aux rendez-vous et aux séances.
- **L'appel n'existe qu'une fois l'adresse confirmée** (étape 12C), par un code ou un lien. Avant, l'heure est seulement gardée 15 minutes dans
  Redis, avec des empreintes : ni prénom, ni adresse, rien chez la doula ni chez l'administrateur, et aucun message en attente.
- **Un lien ouvert ailleurs ne réserve rien.** Quelqu'un peut demander un appel avec l'adresse d'une autre et son propre numéro. Dans un autre
  navigateur que celui de la demande, ou avant la double authentification, l'écran montre l'heure, la doula et le numéro : la mère confirme ou refuse
  (`waiting-call.ts`, 15 minutes dans Redis). Le code, lui, ne marche que dans le navigateur de la demande.
- Garder une heure ne lit aucun compte. La réponse, sa durée et l'heure qui disparaît sont donc les mêmes pour une inconnue, une mère, une
  doula ou un compte arrêté. Seul l'e-mail reçu dit la vérité, à la propriétaire de la boîte.
- La confirmation ouvre aussi le compte gratuit, avec la version des textes acceptés. Une mère connectée ne confirme pas une seconde fois.
- Un seul appel à venir par mère. Elle ne l'apprend qu'une fois connectée.
- Voir, déplacer ou annuler demande d'être connectée. Aucun identifiant n'est reçu : le serveur trouve l'appel de la session. Les liens à jeton
  des anciens e-mails n'ouvrent plus rien.
- Objets d'e-mail et fichier calendrier : ni grossesse, ni bébé, ni le mot « doula » dans l'objet.
- Le lien de secours de la doula est une adresse https valide. Il ne part ni par e-mail, ni par l'API publique.
- Redis ne contient que l'identifiant d'un message. Une erreur d'envoi y est remplacée par un texte fixe.

| Limite | Valeur |
| --- | --- |
| Demandes de réservation par adresse IP | 10 par heure |
| Heures gardées en même temps | 5 par adresse IP, 2 par adresse e-mail (la plus ancienne s'en va), 1 par navigateur et par adresse |
| Durée d'une heure gardée | 15 minutes, jamais prolongée par un nouvel e-mail |
| Demandes par e-mail, depuis une même adresse IP | 6 en 24 heures |
| Durée de la réponse | Toujours un palier de 300 ms |
| Réservations par doula | 12 en 24 heures, annulées et heures gardées comprises. La doula est prévenue par e-mail |
| Lecture des heures libres, par IP | 240 par heure |
| Réservations, déplacements et annulations d'une mère connectée | 20 par heure |

### Administrateur et doulas
Fiches : Authorization, Multifactor Authentication, Logging. Code : `server/api/admin/`, `server/utils/doulas.ts`, `departure.ts`, `cohorts.ts`,
`journal.ts`, `accounts.ts`.

- **Créer un administrateur :** `pnpm admin:create adresse Prénom`, sur le serveur. Aucune route web ne crée un administrateur ni ne change un rôle.
- **Dernier administrateur :** la base refuse de désactiver, d'effacer ou de changer le dernier compte actif (déclencheur `last_active_admin`).
- **Ce qu'il ne lit pas :** `tests/unit/rights.spec.ts` refuse que le code de l'administration nomme les tables des messages, plans, notes, dates et
  accords. `rights.api.spec.ts` cherche en plus des textes témoins dans chacune de ses pages et de ses réponses. Il ne reçoit ni
  l'e-mail ni le numéro des mères.
- **Invitation :** jeton de 32 octets après `#`, 48 heures, un seul usage, empreinte seule en base. Un nouveau lien annule l'ancien. Ouvrir la page
  ne consomme rien. La session ouverte s'arrête à la double authentification.
- **Adresse déjà connue :** refusée. L'administrateur l'apprend ; il est déjà vérifié, et limité à 20 invitations par heure.
- **Réservable :** état actif et installation terminée. Une seule règle, `BOOKABLE`, relue sous verrou au moment de réserver.
- **Téléphone perdu d'une doula :** vérification de moins de 10 minutes **et** nouveau code de l'administrateur. Sessions coupées, doula prévenue.
  Pour un administrateur : `pnpm mfa:reset`, sur le serveur seulement.
- **Arrêter un accès :** vérification récente. Tout se fait dans une transaction : si une doula choisie n'est plus libre, rien ne change. L'état est
  relu à chaque requête, donc l'accès tombe même si Redis est en panne.
- **Vérification récente aussi pour :** inviter, changer une offre ou un réglage, et changer le lien visio d'une doula.
- **Journal :** écrit dans la même transaction que l'action. Identifiants, nombres et états ; ni nom, ni e-mail, ni donnée de santé. Un déclencheur
  de la base refuse toute modification et tout effacement.

### Vente et argent
Fiches : Third Party Payment Gateway Integration, Transaction Authorization, Business Logic Security. Code : `server/utils/payments/`, `proposals.ts`,
`checkout.ts`, `installments.ts`, `refunds.ts`, `sales.ts`.

- **Le navigateur n'envoie jamais un prix.** Il envoie son lien et la version des textes acceptés. Tout champ en plus répond 400. Le prix est
  figé dans la proposition le jour de l'envoi.
- **Lien personnel :** 32 octets après `#`, 7 jours, empreinte seule en base. La page ne montre ni prénom de la mère, ni e-mail, ni compte existant.
  Un nouveau lien part seulement à l'adresse de l'appel, cinq fois au plus.
- **La doula** ne propose qu'après son propre appel noté « fait », dix fois au plus en 24 heures. Elle ne choisit ni prix, ni adresse, ni doula.
- **L'accès s'ouvre dans une seule fonction, `applyPayment()`,** après lecture de l'état chez le prestataire. Montant, devise et numéro d'essai sont
  comparés à la base. La page de retour n'ouvre rien.
- **Une seule page de paiement à la fois** par échéance, garantie par un index unique : deux onglets ne paient pas deux fois.
- **Places d'un groupe :** comptées sous verrou, places gardées 32 minutes comprises. Payé trop tard et groupe complet : aucun accès, plus aucun
  prélèvement, l'administrateur est prévenu.
- **Doula arrêtée ou vente annulée pendant le paiement :** aucun accès, remboursement à faire.
- **Remboursement :** vérification de moins de 10 minutes, nouveau code et montant restant attendu. Un déclencheur de la base refuse de dépasser le
  montant payé. Motif choisi dans une liste, sans texte libre.
- **Prélèvement :** seulement s'il a été annoncé au moins deux jours avant. L'essai est écrit avant l'appel : une coupure reprend avec la même clé.
- **Stripe :** derrière `server/utils/payments/`, bac à sable seulement. Le site refuse de démarrer avec une vraie clé sans `REAL_PAYMENTS=oui`, et avec
  une clé de test sur un vrai site. Fonctionnement et liste « Passer en réel » : [stripe.md](stripe.md).
- **Carte gardée pour trois fois :** accord à part, daté. Effacée chez Stripe quand tout est payé, rendu ou supprimé. La changer : la mère seule.
- **Prélèvement coupé :** le prestataire dit d'abord s'il a eu lieu. Jamais deux débits pour une échéance.
- **Remboursement :** l'accès se ferme après la confirmation du prestataire, pas au clic.
- **Contestation :** e-mail à l'administrateur avec la date limite, accès gardé, aucun autre prélèvement, aucun remboursement en plus. Perdue, il décide de
  fermer l'accès ou non : vérification récente, nouveau code, confirmation, ligne dans `sale_events`. Rien n'est effacé.
- **Panne :** le worker relit chaque minute les paiements restés ouverts depuis plus de deux minutes.
- **Journal des ventes (`sale_events`) :** qui, quoi, quand, combien. La base refuse toute modification et tout effacement.
- **Relevé comptable :** vérification récente, 400 jours au plus, aucun nom de mère. Une cellule qui commence par `=`, `+`, `-` ou `@` devient du texte.
- **Carte :** aucun champ de carte n'existe sur le site, même en simulation. Seule la référence du prestataire est gardée, puis effacée.
- **Prestataire simulé :** refusé au démarrage si `APP_URL` n'est pas cette machine. Ses pages répondent alors 404. `pnpm check:publication` échoue
  jusqu'à un vrai achat remboursé.
- **Mots neutres :** objets d'e-mail, relevé bancaire et numéros de vente ne disent rien d'une grossesse.

### Programme et médias
Fiches : Authorization, File Upload, Cross Site Scripting Prevention. Code : `server/utils/program.ts`, `server/utils/media/`.

- `openModule()` est le seul endroit qui ouvre un module. La page, chaque adresse de média, la fiche, les sous-titres et **chaque morceau de fichier** y passent.
  Une suspension, un remboursement ou une expiration compte donc dès la demande suivante.
- Ouverture d'un groupe : minuit chez la mère, `n` jours avant la séance. Chaque délai est gardé avec sa date (`module_leads`) : le raccourcir ne referme rien.
- Avant l'ouverture, seuls le titre et la date sortent du serveur. Un module non relu répond « en préparation » sur un vrai site, même à la doula et à l'administrateur.
- Adresse de fichier : dix minutes, signée avec la personne, le module et le fichier. La personne n'y est pas lisible. Il faut aussi sa session.
- Les fichiers locaux sont dans `media-local/`, hors de `public/`. Ce fournisseur refuse de démarrer si le site n'est pas sur cette machine.
- Texte d'un module : découpé en titres, paragraphes et listes, puis affiché par Vue. Une balise reste du texte. Les caractères invisibles sont retirés.
- Sous-titres : refaits à partir des seuls temps et textes. Ni style, ni position, ni balise.
- **CSP : rien n'a été ajouté.** `media-src 'self'` suffisait déjà. L'étape 13 ajoutera un seul domaine exact.
- Référence de la cliente : huit caractères de son identifiant, sur la vidéo et en bas de page. Ni nom, ni e-mail.
- Progression : lue et écrite seulement avec l'identifiant de la session. Administrateur : des totaux arrondis par cinq, rien sous cinq mères.
- Écran verrouillé : « Écoute 1 » ou « Vidéo 1 », jamais le titre du module.

### Séances et rendez-vous
Fiches : Authorization, Transaction Authorization. Code : `server/utils/agenda.ts`, `appointments.ts`, `cohort-sessions.ts`, `agenda-notices.ts`.

- **Lien externe :** un secours, éteint au départ. Allumé, il n'arrive que sur la page d'appel, de 10 minutes avant jusqu'à la fermeture. Jamais pour une cliente
  suspendue, un autre groupe, une personne sortie par la doula ou un appel terminé. Le serveur n'envoie rien : le bouton n'est pas seulement caché.
- Une mère ne reçoit ni le nom, ni le nombre des autres participantes.
- `bookAppointment()` verrouille l'agenda et l'accès : solde, fin d'accès, suspension, absences et conflits sont relus sous ce verrou. Remettre un rendez-vous en « prévu » passe par les mêmes contrôles.
- La base refuse deux événements de la même doula au même moment, quelle que soit la table.
- Rappels : un par personne et par heure de rendez-vous, garanti par un index unique. Relus au moment d'envoyer : déplacé ou annulé, l'ancien ne part pas.
- E-mails et fichier calendrier : ni lien visio, ni prénom, ni thème, ni « grossesse », ni « bébé ». Seul le nom du site, « YourFavoriteDoula », est dans le titre : c'est votre choix de l'étape 12C.
- Un rendez-vous médical ajouté à l'agenda ne porte pas ce nom.

### Salle d'appel
Fonctionnement et ports : [appels-video.md](appels-video.md). Code : `server/utils/rooms/`. Tests : `rooms.spec.ts`, `room.api.spec.ts`, `room.spec.ts`.

- **Le jeton** est créé par le serveur, après le rôle, le rendez-vous, l'heure et l'accès. Une personne, une salle, deux minutes pour entrer. La mère n'en reçoit
  un que si sa doula est dans la salle. Il ne donne aucun droit d'administration, à personne ; seule la doula peut partager son écran.
- **Le nom de la salle** et le numéro de chaque personne sont tirés au hasard. LiveKit reçoit un prénom, jamais un e-mail ni un numéro de compte.
- **Un droit retiré :** le worker relit les salles toutes les dix secondes. Il fait sortir et ferme la porte. Dans les tests, toujours en moins de 25 secondes.
- La doula coupe un micro ou fait sortir par notre serveur, qui revérifie que la salle est la sienne. Aucune route n'allume un micro ni une caméra.
- **L'administrateur** reçoit 403 partout, y compris pour un enregistrement.
- **Annonces de LiveKit :** signature vérifiée sur le texte exact, traitées une seule fois, en désordre sans dégât. 20 fausses par heure et par adresse IP.
- **Caméra, micro et partage d'écran** ne sont permis par les en-têtes que sur la page d'appel. Le partage, seulement chez la doula. La CSP n'y ajoute qu'une adresse exacte.
- **Discussion écrite :** de navigateur à navigateur, affichée comme du texte, jamais gardée.
- **Promesse exacte :** les écrans ne disent nulle part « chiffré de bout en bout ». Le serveur relaie le son et l'image.
- Entrées et relectures d'une salle : 1 500 par heure et par personne, car la page d'attente redemande toutes les cinq secondes.

### Enregistrement du son
Éteint. Code : `recordings.ts`, `recording-file.ts`. Tests : `recordings.spec.ts`, `pnpm recording:test`.

- Trois conditions à chaque demande : réglage allumé, service prêt, rendez-vous individuel avec les deux présentes. L'accord porte sa date et la version du texte.
- Un accord ne vaut que pour la demande en cours : deux minutes, une seule fois. Après un refus, la doula ne peut pas redemander pendant cet appel.
- Il s'arrête si l'une sort, si l'accès se ferme, si le rendez-vous est annulé ou si le réglage s'éteint. Un enregistrement inconnu de la base est arrêté.
- Fichier en AES-256-GCM, par morceaux, avec une clé par fichier, elle-même chiffrée par `MESSAGE_KEY`. Un morceau changé, déplacé ou manquant ne s'ouvre pas.
- **En clair quelques instants :** le service écrit d'abord un MP3 dans `RECORDING_DIR`, lisible par le seul compte du site. Il est effacé une fois chiffré ; un reste de six heures aussi.

### Agenda et rappels
Code : `shared/utils/calendar.ts`, `server/utils/calendar-mail.ts`, `agenda-notices.ts`, `call-notices.ts`.

- Fichier et liens Google ou Outlook : titre neutre, date, heure, lien vers le site sans jeton. Ouvrir un lien d'e-mail ne change rien.
- Le même événement garde son numéro : déplacé, il se met à jour ; annulé, il s'annule.
- Trois rappels au plus, relus au moment d'envoyer. Une réservation tardive ne reçoit que ceux qui servent encore.

### Messages
Fiches : Cryptographic Storage, Key Management, Logging, Cross Site Scripting Prevention. Code : `server/utils/message-crypto.ts`, `messages.ts`, `care.ts`.

- **Chiffrement :** AES-256-GCM avec `MESSAGE_KEY`, différente d'`AUTH_KEY` et de `TOTP_KEY` (le site refuse de démarrer sinon). Chaque texte est lié à son numéro, à sa mère et à sa doula :
  recopié ailleurs, il ne s'ouvre plus. La base refuse un texte en clair.
- **Ce que cela protège :** une sauvegarde volée, un disque perdu, un accès en lecture à la base. Sans la clé, aucun texte ne se lit.
- **Ce que cela ne protège pas :**
  - Qui a la base **et** `.env`, ou contrôle le serveur, lit tout. Garder la clé ailleurs que les sauvegardes. Ce n'est pas un chiffrement de bout en bout.
  - **Dans une sauvegarde volée, le reste est en clair :** qui écrit à quelle doula, quand, combien de fois, si c'est lu, la longueur approchée de chaque texte ; prénoms, e-mails, dates des
    rendez-vous, absences, réponses types et **liens visio**. Le seul fait d'être cliente peut révéler une grossesse. Les sauvegardes doivent donc être chiffrées aussi.
  - Un appareil déverrouillé, un compte volé, une capture d'écran.
- **Clé absente :** le site ne démarre pas. **Clé fausse :** le site marche, les messages répondent « indisponible » et rien ne s'écrit. Remettre la bonne clé suffit.
- **Clé perdue :** les messages sont perdus. Il n'existe aucun autre moyen de les lire.
- **Changer la clé :** sauvegarder la base ; mettre l'ancienne valeur dans `MESSAGE_KEY_OLD` et la nouvelle dans `MESSAGE_KEY` ; relancer le site et le worker ; `pnpm messages:rekey` ; quand il annonce
  que tout est fait, vider `MESSAGE_KEY_OLD` et relancer. Interrompu, il reprend où il en était. Une ancienne sauvegarde demande toujours l'ancienne clé.
- **Qui lit :** la mère, et sa doula actuelle pour leur propre conversation. `findCare()` relit la doula actuelle à chaque requête : l'ancienne reçoit la même réponse que pour une inconnue.
- **Anciens échanges :** fermés pour la nouvelle doula. Seule la mère les ouvre, et les referme quand elle veut. Un nouveau changement de doula retire l'accord,
  et il ne vaut jamais pour un message écrit après lui à une autre doula.
- **Administrateur :** un nombre et une durée. Aucune de ses routes ne nomme le contenu ; un test lit le code pour le vérifier.
- **« Demander de l'aide » :** l'administrateur reçoit le prénom de la doula, jamais la cliente ni le message.
- **E-mail :** « Un message t'attend », un par heure au plus. Redis ne reçoit qu'un numéro.
- **Affichage :** toujours du texte. Un lien écrit par la doula s'affiche en entier, s'ouvre au clic seulement, sans dire d'où l'on vient. Un lien écrit par une mère n'est pas cliquable.
- **Brouillon :** en clair sur l'appareil, 7 jours au plus, rangé par compte, effacé à l'envoi et à la déconnexion.
- **Conservation :** même double accord que pour les appels (durée relue, puis activation séparée). Jamais pendant un accompagnement en cours.

### Pause, message de la semaine et notifications
Fiches : Access Control, Logging, Server Side Request Forgery Prevention, HTML5 Security. Code : `server/utils/pause.ts`, `may-send.ts`, `weekly-rules.ts`, `weekly.ts`, `push.ts`, `offline-page.ts`.

- **Une seule décision :** `maySend()` donne une autorisation à usage unique, pour une adresse, valable une minute. `sendMail()` et `sendPush()` refusent sans elle. La pause est donc relue
  juste avant le départ, même pour un envoi déjà prévu. `tests/unit/may-send.spec.ts` parcourt tous les types d'envoi et le code qui envoie.
- **Limite :** un e-mail déjà remis au serveur d'envoi ne se rattrape pas. L'écran le dit.
- **Prélèvements :** la pause est relue avant de préparer l'essai, puis avant d'appeler le prestataire. Un prélèvement déjà demandé est suivi jusqu'à sa réponse.
- **Qui lève la pause :** la mère, avec sa session. Aucune autre route, aucune commande.
- **Raison :** aucun champ, aucune colonne. Une requête avec un champ en plus répond 400.
- **Qui voit la pause :** la mère, sa doula actuelle, l'administrateur (« ne pas relancer », sur la vente). Ni journal, ni statistique, ni export comptable, ni e-mail avec un nom.
- **Message de la semaine :** la semaine est réservée en base avant l'envoi. Dans le doute, il ne repart pas. Fenêtre de deux heures, jamais entre 21 h et 8 h, cinq jours au moins entre deux.
- **Désinscription :** jeton de 256 bits, gardé haché, envoyé en POST (RFC 8058). Une visite n'arrête rien. La réponse ne dit pas si le lien est connu.
- **Notifications :** un seul texte pour toutes, « Vous avez un rappel dans YourFavoriteDoula », sans charge utile. L'adresse donnée par le navigateur doit être en https, sur le port normal, chez Apple, Google, Mozilla ou Microsoft ; aucune redirection
  n'est suivie. `PUSH_KEY` est différente des autres clés. Chaque abonnement est lié à une session : déconnexion, pause, autre choix et suppression du compte l'effacent.
- **Service worker :** il ne garde que `/numeros`, une page publique. Aucune autre réponse n'est lue ni gardée. Il est servi « no-store », et une nouvelle version efface l'ancienne.

### Mon carnet
Fiches : Access Control, Cryptographic Storage, Logging, HTML5 Security. Code : `server/utils/notebook.ts`, `notebook-store.ts`, `visits.ts`, `visit-reminders.ts`, `message-crypto.ts`.

- **Chiffrement :** même clé, même format et même rotation que les messages (`sealNote()`, `openNote()`, `pnpm messages:rekey`). Réponses, choix, prénoms, numéros, lieu, type, questions et notes
  sont dans un seul bloc, lié à son numéro et à sa mère. Clé fausse : 503, rien ne s'écrit.
- **En clair dans la base :** le type de plan, la date du rendez-vous et du rappel, le canal, les partages et leurs dates. Une sauvegarde volée dit donc qu'un rendez-vous existe, pas lequel.
- **Accord à part :** `NOTEBOOK`, daté. Le retirer efface tout le carnet, après confirmation.
- **Qui lit :** la mère. Sa doula actuelle, pour un élément partagé, relu à chaque demande. Ni l'administrateur, ni le relecteur, ni le groupe : un test lit le code de l'administration.
- **Partage :** un élément, une doula. Un déclencheur de la base le ferme quand la doula change. Le journal garde l'action et le compte, jamais le contenu ni le numéro du plan.
- **Deux onglets :** chaque réponse porte sa version. Une version dépassée répond 409 avec l'autre texte ; la mère choisit.
- **Rappel :** éteint au départ. Texte fixe, sans type, lieu ni question. Réservé en base avant l'envoi, donc jamais deux fois. Une pause l'éteint ; la reprise ne le rallume pas.
- **Fichier calendrier :** fabriqué dans le navigateur, titre « Rendez-vous ». Un avertissement dit qu'il sort de l'application.
- **Impression :** par le navigateur. Aucun PDF sur le serveur, aucun lien. Titre de la page, donc nom du fichier proposé : « YourFavoriteDoula ». L'en-tête ajouté par certains navigateurs montre
  l'adresse de la page : un numéro, aucun mot sensible.
- **Hors connexion :** rien n'est gardé sur l'appareil. Le texte reste dans la page ouverte, et l'écran le dit. Page fermée sans réseau : ce qui n'est pas parti est perdu.
- **Ce que cela ne protège pas :** un fichier PDF ou une feuille une fois sortis, un téléphone déverrouillé, une doula qui recopie ce qu'elle a lu avant l'arrêt du partage.

### Limites de requêtes
Fiches : Denial of Service, Bot Management and Anti-Automation, Credential Stuffing Prevention.

- Corps : 100 Ko au plus, sinon 413. Taille non annoncée : 411. Code : `server/utils/body-limit.ts`.
- Connexion : voir le tableau plus haut.
- Appels : voir le tableau de la partie « Appel découverte ».
- Vente : 240 ouvertures de lien par heure et par IP ; 20 paiements ou nouveaux liens par heure pour une même vente ; 20 notifications fausses par heure et par IP.
- Programme : 1 200 enregistrements de position et 300 demandes d'adresse de média par heure et par personne.
- Messages : 40 par heure et par personne, 4 000 signes au plus. Rendez-vous : 20 changements par heure. « Demander de l'aide » : 5 par heure.
- Carnet : 1 200 enregistrements et 600 lectures par heure et par personne. Testé sur chacune des cinq routes de lecture.
- Recherche d'un administrateur : 120 par heure, dix résultats par sorte. Un e-mail se cherche en entier.
- Une requête à la base s'arrête après 15 secondes : une base bloquée répond 503 au lieu d'attendre sans fin.
- L'adresse IP vient de Caddy. Hors de cette machine, le site refuse de démarrer si `TRUSTED_PROXIES` est vide. Ne jamais croire un `X-Forwarded-For` envoyé par le navigateur.
- Si Redis est en panne, la connexion est refusée. Les pages publiques restent ouvertes, mais les heures
  libres et la réservation répondent 503.

### Ce qui coûte cher au serveur

| Travail | Protection |
| --- | --- |
| Recréer une image, lire un PDF | Équipe seulement, taille limitée, 120 fichiers par heure |
| Export complet d'un compte | 5 par heure, avec une preuve récente |
| Calcul des heures libres | 240 par heure et par adresse IP |
| Page d'accueil et espace de la mère | 25 mères actives sur cette machine bridée : médiane de 0,1 à 1,2 s, aucun refus |

### Dépendances
Fiches : NPM Security, Vulnerable Dependency Management.

- `pnpm audit:deps` avant chaque commit d'étape. Le résultat attendu est zéro alerte moyenne ou plus.
- Délai de correction : 48 heures pour une faille critique, 7 jours pour une haute, 30 jours pour une
  moyenne. **À VALIDER.**
- `pnpm install --frozen-lockfile` en production et dans l'intégration continue.
- Seuls les paquets de `allowBuilds` peuvent exécuter un script d'installation.
- Le 23 décembre 2026, l'audit signalait 26 failles, dans `tar`, `minimatch`, `glob`, `mysql2` et
  `effect`. Aucun de ces paquets n'est livré dans le serveur de production. Ils sont corrigés par
  `overrides` dans `pnpm-workspace.yaml`. Trois passent à une version majeure plus récente que celle
  demandée : retirer ces lignes dès que Nuxt suit.
- Le 29 décembre 2026, l'audit signalait 7 failles, dont 2 hautes, dans `node-forge`, utilisé seulement par le serveur de développement et absent du
  serveur de production. Fixé à la 1.5.0, la plus ancienne version corrigée.
- Le 30 décembre 2026, l'audit signalait 2 failles, une moyenne dans `minimatch` et une basse dans `tar`, deux outils de construction. Relevés à
  11.0.30 et 8.2.3 par `overrides`.

### Secrets
Fiche : Secrets Management.

- Dans `.env`, jamais dans Git, et lus seulement par `getEnv()`. `.env.example` ne contient aucune
  vraie valeur.
- Jamais dans `runtimeConfig.public` ni dans un fichier de `app/` : tout y est visible.
- Valeurs différentes en développement, en test et en production.
- Un secret exposé est remplacé tout de suite, pas seulement effacé : [incident.md](incident.md).
- Sur le serveur : créés par `yfd installer`, donnés par `yfd cle`, jamais affichés. Chaque phase a les siens.

### Journaux
Fiches : Logging, Logging Vocabulary.

- Une ligne JSON par événement, avec l'heure en UTC. Code : `server/utils/security-log.ts`, dont le type
  n'accepte ni e-mail, ni code, ni jeton. L'adresse IP y est une empreinte raccourcie.
- À journaliser : connexions réussies et refusées, accès refusés, limites atteintes, signatures fausses,
  suppressions de compte, changements d'adresse, exports, vérifications d'identité. Jamais un accord ni une date :
  la seule présence de la ligne parlerait d'une grossesse.
- Jamais : e-mail, nom, message, note, date de naissance, jeton, cookie, corps de requête, ou partie de
  l'adresse après `?`. Désigner une personne par son identifiant interne.
- Une recherche d'administrateur part en POST : ni un prénom, ni une adresse n'entre dans l'adresse de la page, l'historique ou un journal.
- Une page introuvable est normale : une ligne courte, niveau `info`, sans pile d'appels. Le niveau `error` est
  gardé pour les vraies pannes. Une adresse passe par `getLogPath()`, qui retire la partie après `?`, les
  caractères de contrôle, et ce qui ressemble à un e-mail ou à un jeton.
- Une adresse mal encodée est remplacée avant d'arriver à Vue Router (`server/middleware/0.address.ts`), qui
  l'écrirait sinon telle quelle dans le journal.
- Ne jamais écrire `console.error(error)` : un message de Prisma peut contenir la donnée refusée.
- Sur le serveur, 50 Mo au plus par programme. Caddy raccourcit les adresses IP et retire ce qui suit « ? », erreurs comprises (essayé).
- GlitchTip : `error-report.ts` reconstruit chaque envoi depuis une liste fermée. `tests/unit/watch.spec.ts` relit ce qui part.
- **À VALIDER** : durée de conservation des journaux.

### Gestion des erreurs
Fiche : Error Handling. Code : `server/error-handler.ts`.

- Une erreur inattendue répond « Server Error », sans plus. Le journal garde son type et son
  emplacement, jamais son message.
- Le texte affiché vient de `app/error.vue` et des traductions.
- Une erreur prévue utilise `createError` avec un code 4xx. Son message est visible : ne rien y mettre
  de personnel.
- En cas d'échec d'un contrôle, l'accès est refusé.

### Webhooks de paiement
Fiches : Webhook Security, Third Party Payment Gateway Integration.

- Route : `server/api/payments/notification.post.ts`, la seule sans contrôle d'origine : le prestataire n'est pas un navigateur.
- Signature vérifiée sur le corps brut, avant de lire le contenu. Plus de cinq minutes : refusée. Pour Stripe, bibliothèque officielle.
- Signature absente, fausse ou ancienne : 400, sans explication.
- La notification dit seulement « regarde » : l'état est relu chez le prestataire. Son ordre d'arrivée ne compte donc pas.
- Son numéro est noté, puis le worker la traite (BullMQ, cinq essais). Redis vidé : la base la retrouve dans la minute. Déjà connue : 200, sans rien refaire.
- Montant, devise, essai, numéro du prestataire et mode test sont comparés à notre base avant tout accès.
- Une fois par heure, la liste des événements du prestataire est comparée à la nôtre.
- La base garde un numéro, un type et l'objet à relire, jamais le contenu. Taille limitée à 100 Ko, comme les autres routes.
- **CSP inchangée :** la page de Stripe s'ouvre par une redirection. Aucun script, cadre ni appel de Stripe sur nos pages.

## 3. Exigences ASVS 5.0.0 par étape

Historique, écrit étape par étape. Le relevé complet et à jour est dans [asvs.md](asvs.md) : en cas de différence, c'est lui qui compte.

Sélection des niveaux 1 et 2 utiles au projet. Le texte exact est dans l'ASVS.

### Socle (3A)

| Exigences | Sujet | État |
| --- | --- | --- |
| V3.4.1 | HSTS d'un an, sous-domaines compris | Testé |
| V3.4.2 | Aucun CORS | Testé |
| V3.4.3, V3.4.6 | CSP avec nonce, affichage dans un cadre interdit | Testé |
| V3.4.4, V3.4.5 | `nosniff` et politique `Referer` | Testé |
| V13.4.2, V15.2.3 | Rien de réservé au développement en production | Testé pour les maquettes |
| V16.5.1 | Message d'erreur générique | Testé |
| V16.2.5 | Pas de donnée sensible dans le journal d'erreurs | Testé |
| V1.2.4 | Requêtes paramétrées | Appliqué par Prisma, sans test dédié |
| V15.1.1, V15.2.1 | Délais de correction des dépendances | Écrit, délais à valider |
| V15.1.2 | Inventaire des paquets | `pnpm-lock.yaml` ; pas de SBOM |

### Site public (4)

| Exigences | Sujet | État |
| --- | --- | --- |
| V1.2.1, V1.2.2, V3.2.2 | Textes et adresses échappés | Testé sur les pages publiques. Aucune ne montre encore un texte écrit par une cliente |
| V1.3.1 | Nettoyage du HTML des articles | Sans objet : aucun HTML n'est accepté, un article est fait de blocs de texte (étape 10) |
| V2.1.1, V2.2.1, V2.2.2 | Validation écrite et faite par le serveur | Sans objet à l'étape 4. Testé à l'étape 5 |
| V2.4.1 | Protection contre les robots | Testé à l'étape 5, avec la réservation |
| V3.7.2 | Redirections vers des adresses connues seulement | Testé pour la connexion ; les pages publiques ne redirigent pas |
| V13.4.2 | Rien de réservé au développement en production | Testé : maquettes absentes, 3D absente des autres pages |

### Connexion, sessions et droits (3E)

| Exigences | Sujet | État |
| --- | --- | --- |
| V3.3.1 à V3.3.4 | Cookies | Testé |
| V3.5.1, V3.5.3 | CSRF et méthodes HTTP | Testé |
| V6.1.1, V6.3.1 | Limites contre les essais répétés | Testé |
| V6.3.2 | Aucun compte par défaut | Le seed refuse la production ; testé |
| V6.3.3 | Plusieurs facteurs | Testé pour la doula et l'admin. Au choix pour les mères : **écart** |
| V6.3.8 | Existence d'un compte impossible à deviner | Réponse et durée testées |
| V6.4.4 | Perte du second facteur | Commande sur le serveur, testée. Vérifier l'identité reste un geste humain |
| V6.5.1 à V6.5.4, V6.6.3 | Codes à usage unique, aléatoires, limités | Testé |
| V6.5.5 | 10 minutes au plus pour un lien ou un code | Testé |
| V6.6.2 | Code et lien liés à la demande d'origine | Code : testé. **Écart** pour le lien |
| V7.1.1, V7.2.1 à V7.2.4 | Création des sessions | Testé |
| V7.1.2 | Nombre de sessions en même temps | **Écart** : pas de maximum |
| V7.3.1, V7.3.2, V7.4.1, V7.4.2 | Durée et fin des sessions | Testé |
| V7.4.4 | Déconnexion visible sur les pages privées | Présente sur les deux accueils |
| V7.4.5 | L'admin coupe les sessions de quelqu'un | En partie : `pnpm mfa:reset`, `changeRole()`. Pas d'écran |
| V7.5.1 | Nouvelle preuve avant un changement sensible | Testé, avec le second facteur s'il est actif |
| V7.5.2 | Voir et fermer ses sessions | Liste, une seule, toutes les autres : testé. **Écart** : voir la partie 4 |
| V7.4.3 | Couper les autres sessions après un changement de facteur | Testé à l'activation et au changement d'adresse |
| V6.3.7 | Prévenir d'un changement de sécurité | Testé |
| V2.2.1, V15.3.3 | Champs acceptés, dont le rôle | Testé sur « Mon compte » |
| V14.2.6 | Ne montrer que le nécessaire | Testé : la doula ne reçoit aucune donnée de santé |
| V8.2.1, V8.3.1 | Droits par rôle, vérifiés sur le serveur | Testé |
| V11.4.1, V11.5.1 | Empreintes et valeurs aléatoires | Testé |
| V14.2.1, V14.3.1 à V14.3.3 | Rien de sensible dans l'adresse, le cache ou le navigateur | Testé dans Chromium |
| V16.3.1 à V16.3.3 | Journal des connexions et des refus | Testé |

### Plans et notes (11)

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.1.1, V8.1.2, V8.2.1 à V8.2.3, V8.3.1 | Droits par rôle, par donnée et par champ | Testé : `tests/e2e/notebook.api.spec.ts`, `tests/db/notebook.spec.ts` |
| V11.3.2, V14.2.4 | Textes chiffrés, liés à leur numéro et à leur mère | Testé, rotation de la clé comprise |
| V14.2.2, V14.3.2 | Rien dans les caches, le service worker ni Redis | Testé : `notebook.api.spec.ts`, `weekly.spec.ts`, `mailer.spec.ts` |
| V16.2.5 | Aucun texte dans les journaux | Testé sur la sortie du site |
| V2.3.4, V15.4.2 | Deux onglets, deux processus | Testé |
| V14.1.1, V14.1.2 | Classement des données sensibles | Écrit dans `points-juridiques.md`, à valider |
| V15.3.1, V15.3.3 | Champs renvoyés et acceptés | Testé : un champ en plus répond 400 |
| V5.4.2 | Nom des fichiers PDF exportés | Testé dans Chromium, A4 et Letter |

### Programme (7)

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.2.1, V8.2.2, V8.3.1 | Module, fichier et progression réservés à leur mère | Testé : `tests/db/program.spec.ts`, `tests/e2e/program.api.spec.ts` |
| V5.3.2, V5.4.1 | Chemin et nom des fichiers choisis par le serveur | Testé : adresse falsifiée, `../`, fichier demandé en direct |
| V1.2.1 | Texte d'un module affiché sans être exécuté | Testé : texte et sous-titres piégés |
| V14.2.1 | Adresse de fichier sans donnée personnelle, limitée dans le temps | Testé : copiée, modifiée, expirée |

### Vente et paiement (6A, 6B)

| Exigences | Sujet | État |
| --- | --- | --- |
| V2.3.1 | Étapes dans l'ordre : appel, proposition, paiement, accès | Testé : `tests/db/sales.spec.ts` |
| V2.3.3, V2.3.4 | Transactions, dernière place d'un groupe | Testé : deux mères en même temps, place libérée après 32 minutes |
| V2.2.1, V2.2.2 | Prix, montant et devise vérifiés par le serveur | Testé : `tests/e2e/sales.api.spec.ts` |
| V8.2.1, V8.2.2 | Chaque mère ne voit que ses achats, chaque doula que ses propositions | Testé entre deux mères et entre deux doulas |
| V14.2.4, V16.2.5 | Aucun numéro de carte, nulle part | Aucun champ n'existe ; testé sur la page de paiement simulé. Stripe : page hébergée chez lui |
| V13.2.4, V13.2.5, V15.3.2 | Services extérieurs autorisés, sans redirection | Un seul fichier appelle Stripe : testé dans `tests/unit/stripe.spec.ts` |
| V16.5.2, V16.5.3 | Panne du prestataire : ne rien ouvrir | Testé avec un faux Stripe en mémoire : panne, réponse perdue, événement perdu (`tests/db/stripe.spec.ts`) |

### Appel découverte (5)

| Exigences | Sujet | État |
| --- | --- | --- |
| V2.2.1, V2.2.2, V2.2.3 | Heure, fuseau et champs vérifiés par le serveur | Testé : `tests/unit/slots.spec.ts`, `tests/e2e/booking.api.spec.ts`, changements d'heure de 2027 compris |
| V2.3.3, V2.3.4 | Tout ou rien, un créneau pris une seule fois | Testé : `tests/db/calls.spec.ts` |
| V2.4.1 | Robots : limites, champ piège, plafond du jour | Testé, avec les limites de la partie 4 |
| V8.2.1, V8.2.2 | Seule la doula de l'appel le voit et le change | Testé entre deux doulas |
| V14.2.1 | Aucun jeton dans une adresse envoyée au serveur | Testé dans les journaux |
| V14.2.4 | Effacement des anciens appels | Testé, mais désactivé tant que la durée n'est pas relue par un juriste |

### Administrateur et doulas (5B)

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.1.1, V8.1.2 | Règles d'accès écrites | Tableau des droits, comparé au code par un test |
| V8.2.1, V8.2.2 | Droits par fonction et par donnée | Testé : chaque case du tableau, chaque page, identifiants devinés |
| V1.1.1 | Texte ramené à sa forme simple avant le contrôle | Testé pour le mot d'annulation : `tests/unit/note.spec.ts` |
| V8.3.1 | Droits vérifiés par le serveur | Testé |
| V8.3.2 | Un droit retiré l'est tout de suite | Testé : doula désactivée pendant sa session et pendant une réservation |
| V6.4.4 | Remplacer un second facteur perdu | Testé. L'identité de la doula se vérifie hors du site : **règle à appliquer par l'administrateur** |
| V2.3.3 | Tout ou rien | Testé : `tests/db/several-doulas.spec.ts`, `tests/db/doulas.spec.ts` |
| V16.2.1, V16.4.2 | Qui, quoi, quand ; journal non modifiable | Testé pour l'application. Qui a le mot de passe de la base peut retirer le déclencheur |

### Rendez-vous (8)

| Exigences | Sujet | État |
| --- | --- | --- |
| V2.2.3 | Cohérence des dates et du fuseau horaire, fichier calendrier compris | Testé : changements d'heure de 2027 à Paris, Toronto et Zurich, `tests/db/appointments.spec.ts` |
| V2.3.2, V2.3.4 | Solde respecté, créneau pris une seule fois | Testé : deux demandes en même temps pour le dernier rendez-vous |
| V8.2.1, V8.2.2 | Seules la mère et sa doula actuelle voient et changent | Testé : `tests/e2e/follow.api.spec.ts` |

### Appels vidéo (12C)

WebRTC (V17) s'applique depuis cette étape. LiveKit est un logiciel extérieur : nous testons nos réglages et nos droits, pas son code.

| Exigences | Sujet | État |
| --- | --- | --- |
| V17.1.1, V17.1.2 | TURN : adresses internes refusées, réserves limitées | **À faire** à l'étape 13, avec le vrai serveur |
| V17.2.1 à V17.2.8 | Clés et chiffrement du média, paquets malformés | Laissés à LiveKit et aux navigateurs. **Non testé par nous** |
| V17.3.1, V17.3.2 | Serveur d'entrée : trop de demandes, messages malformés | Limite testée côté site. Côté LiveKit : **non testé** |
| V9.1.1, V9.2.1 | Jetons signés, à durée courte | Testé : signature, durée, droits, salle et personne |
| V8.2.1, V8.2.2, V8.3.2 | Entrer, et perdre ce droit pendant l'appel | Testé avec de vrais navigateurs |

### Messages (8)

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.2.2, V8.3.2 | Conversation privée ; un droit retiré l'est tout de suite | Testé : autre doula, ancienne doula, accord donné puis retiré |
| V11.3.2, V11.3.3 | Chiffrement authentifié | Testé : texte modifié, déplacé, clé fausse (`tests/db/message-key.spec.ts`) |
| V11.2.2, V13.3.4 | Changer de clé | Testé, interruption comprise. Aucune date de changement automatique |
| V1.2.1 | Texte affiché sans être exécuté | Testé dans trois navigateurs |
| V14.2.4 | Durée de conservation | Testé, mais désactivé tant que la durée n'est pas relue par un juriste |
| V14.3.3 | Pas de donnée sensible dans le navigateur | **Écart :** le brouillon, gardé 7 jours pour ne jamais perdre un texte |

### Pause, message de la semaine et notifications (9)

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.2.1, V8.2.2 | Seule la mère met en pause et reprend | Testé : `tests/e2e/pause.api.spec.ts`, avec sa doula, une autre doula, un administrateur et une autre mère |
| V2.3.1, V2.3.4 | Aucun envoi ne contourne la décision ; jamais deux messages la même semaine | Testé : `may-send.spec.ts`, `pause.spec.ts`, `pause-payments.spec.ts`, `weekly.spec.ts` |
| V1.3.6 | Adresses de notification limitées | Testé : `tests/unit/push.spec.ts`. Aucun essai avec un vrai service |
| V14.3.2, V14.3.3 | Rien de privé gardé par le navigateur | Testé hors connexion, dans trois moteurs |
| V16.2.5 | Pause absente des journaux | Testé : aucune ligne écrite |

### Contenus, relecture et fichiers (10)

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.2.1, V8.2.2, V8.3.1 | Relecteur limité à son domaine ; brouillons et fichiers fermés | Testé : `contents.api.spec.ts`, `tests/db/contents.spec.ts` |
| V2.3.1, V2.3.5 | Aucune publication sans l'approbation de la version exacte, par une autre personne | Testé, y compris en écrivant directement dans la base |
| V1.2.1, V1.3.1 | Texte et liens nettoyés à l'enregistrement et à l'affichage | Testé : `tests/unit/contents.spec.ts`, et une page publique avec des balises |
| V5.2.1, V5.2.2, V5.2.6 | Taille, vrai type et nombre de points des fichiers | Testé |
| V5.3.1, V5.3.2 | Noms tirés au hasard, hors du dossier public | Testé |
| V5.4.3 | Recherche de virus | Non faite. Les images sont recréées, les PDF inspectés |
| V16.2.1 | Publier, retirer, inviter : dans le journal | Testé |

### Mise en ligne

| Exigences | Sujet | État |
| --- | --- | --- |
| V12.1.1, V12.1.2, V12.2.1, V12.2.2 | TLS et certificats | Installé et essayé avec des certificats locaux. À vérifier avec Let's Encrypt |
| V4.1.2, V4.1.3, V15.3.4 | Caddy : redirections, vraie adresse IP | Testé en local derrière Caddy (`tests/e2e/proxy.api.spec.ts`). À revérifier sur le serveur, où l'adresse de Caddy doit figurer dans `TRUSTED_PROXIES` |
| V4.2.1 | Caddy : requêtes bien délimitées | Laissé à Caddy et à Node, HTTP/1.1 et HTTP/2 seulement. Pas attaqué |
| V11.1.1, V13.3.1, V13.3.2 | Clés et secrets | Fait : créés sur le serveur, lisibles par un seul compte, gardés à part des sauvegardes |
| V13.2.2, V13.2.3 | Comptes PostgreSQL et Redis aux droits limités | Fait : cinq comptes PostgreSQL, un mot de passe Redis, aucun accès à Internet |
| V13.4.1, V13.4.3 à V13.4.5 | Ni `.git`, ni liste de fichiers, ni TRACE, ni page de suivi publique | Essayé de l'extérieur pendant la répétition. TRACE à revérifier sur le serveur |
| V14.2.4 | Durées de conservation | Suivi et sauvegardes : fait. Données des personnes : attend le juriste |
| V16.1.1, V16.2.1 à V16.2.4, V16.4.1 à V16.4.3 | Inventaire, format et protection des journaux | En partie : format, filtre et taille. Une personne qui prend le serveur peut encore les effacer |

Sans objet aujourd'hui : mots de passe (V6.2), OAuth (V10), GraphQL (V4.3). Jetons autonomes (V9), WebSocket (V4.4) et WebRTC (V17) ne servent qu'aux appels vidéo.

## 4. Limites connues

### Écarts choisis avec l'ASVS niveau 2

- **V6.3.3, V6.3.6 :** une mère se connecte avec sa seule boîte e-mail. Qui lit ses e-mails lit son espace.
  Elle peut activer la double authentification dans « Mon compte », sans obligation. Sans elle, le code qui
  protège les actions sensibles arrive dans la même boîte e-mail.
- **V6.6.2 :** le lien s'ouvre sur un autre appareil que celui de la demande. Une personne trompée peut
  donc envoyer son lien à quelqu'un. L'e-mail rappelle de ne jamais le partager.
- **V7.1.2 :** pas de nombre maximal d'appareils connectés.
- **V7.5.2 :** voir et fermer ses appareils ne redemande pas de code. Une personne inquiète doit pouvoir
  couper un intrus tout de suite. En échange, un intrus peut aussi couper les vrais appareils.

### Ce qui reste faible

- Qui tient un appareil déjà connecté **et** lit la boîte e-mail d'une mère sans double authentification peut
  changer son adresse ou supprimer son compte. L'ancienne adresse est prévenue, mais rien n'annule le changement.
- Une mère qui perd son application et ses codes de secours doit écrire : `pnpm mfa:reset adresse`.
- Les e-mails d'information disent « réponds à ce message » : l'adresse d'envoi devra être lue par quelqu'un.
- Le type d'appareil vient du navigateur, qui peut mentir. Il aide à se repérer, il ne prouve rien.
- Le fichier exporté n'est plus protégé une fois téléchargé. L'écran le dit.
- Supprimer un compte pendant un paiement en trois fois : l'endroit est prévu
  (`settlePendingInstallments()` dans `accounts.ts`), la règle reste à valider avant de passer en réel.
- Un inconnu peut faire partir des e-mails de connexion vers l'adresse d'une cliente, environ 6 par heure. Bloquer davantage lui permettrait d'empêcher la vraie mère d'entrer.
- Il peut aussi rendre les codes d'une mère inutilisables pour la journée. Le lien marche toujours.
- Qui contrôle la boîte e-mail de la doula ne peut pas entrer, mais peut bloquer ses essais de double
  authentification, une heure au plus à chaque fois. Une session déjà ouverte n'est pas touchée.
- Quelqu'un peut envoyer son propre lien à une mère, pour qu'elle écrive dans un compte qui n'est pas le
  sien. Le prénom affiché à l'accueil est le seul indice.
- Des opérateurs mobiles partagent une adresse IP entre beaucoup de clientes : une limite atteinte par
  l'une peut faire attendre les autres.
- Une attaque venue de très nombreuses adresses peut remplir Redis. La connexion répond alors 503.
- Si l'e-mail ne part pas, l'écran ne le dit pas, pour ne pas révéler que le compte existe. Seul le
  journal le montre : une alerte est à prévoir à la mise en ligne.
- Le fournisseur d'e-mails devra avoir le suivi des clics **désactivé** : il réécrirait les liens et
  verrait les jetons.
- Durées comparées sur la machine locale, avec 100 comptes. Pas de mesure sur le vrai réseau.

- **Un robot décidé peut bloquer des heures, quinze minutes à la fois.** Il lui faut trois adresses IP au moins pour fermer l'agenda d'une doula, et
  recommencer sans cesse. Il ne crée plus de faux appels : la doula ne voit rien, et les heures se libèrent seules.
- Quelqu'un peut faire partir un e-mail de confirmation vers l'adresse d'une autre personne. Mêmes délais que la connexion. Sans son geste, rien n'est réservé.
- **Savoir qu'une adresse a déjà un appel :** corrigé à l'étape 12C. Les anciens leurres ont disparu.
- Un e-mail coupé au milieu de l'envoi n'est pas renvoyé si c'est un rappel : mieux vaut un rappel manquant que deux.
- Le nom de l'expéditeur, « YourFavoriteDoula », se voit dans la boîte e-mail, même si l'objet reste neutre.

- **Compte de doula volé, session et application de codes comprises :** l'intrus lit le prénom, l'e-mail et le numéro de ses mères, annule ses appels
  et change son lien visio. Le journal montre le changement de lien. Réponse : arrêter l'accès, pas seulement réinitialiser les codes. Avec la boîte
  e-mail de la doula, il pourrait activer une nouvelle application après une réinitialisation.
- Un administrateur malhonnête ne lit rien d'intime dans l'application. Mais il peut inviter une complice et lui confier des clientes : le journal le
  montre, rien ne l'empêche. Les anciens messages restent fermés sans l'accord de la mère.
- L'administrateur voit qu'une adresse a déjà un compte quand il l'invite.
- Le journal n'est pas une preuve face à quelqu'un qui contrôle le serveur.
- Les prénoms des doulas réservables sont publics, et on peut déduire leurs heures occupées des heures manquantes.
- Le mot d'annulation refuse les adresses, mais pas un numéro de téléphone écrit en chiffres.

- **Qui reçoit le lien d'une proposition** voit l'offre, le prix et le prénom des doulas, et peut payer. L'accès s'ouvre toujours pour l'adresse de
  l'appel, jamais pour la personne qui a payé.
- **Compte de doula volé :** l'intrus peut noter « fait » un vrai appel passé et envoyer à cette mère une vraie proposition, au vrai prix. L'argent
  arrive toujours au même endroit.
- **Compte d'administrateur volé, code compris :** il peut rembourser. L'argent repart seulement vers la carte d'origine, et le journal le montre.
- **Accès à l'espace de Stripe :** qui y entre peut rembourser ou changer l'adresse du webhook sans passer par le site. Double authentification obligatoire.
- **Payé deux fois, ou montant différent :** l'administrateur est prévenu, mais le remboursement se fait chez le prestataire, pas dans l'application.
- L'export de l'administrateur contient les numéros du prestataire : un fichier à garder en lieu sûr.
- Les tests ordinaires parlent à un faux Stripe. Seul `pnpm stripe:test` montre le vrai comportement : voir [stripe.md](stripe.md).

- **La copie d'une vidéo, d'un audio, d'un texte ou d'une fiche n'est pas empêchée.** Une mère qui a payé peut enregistrer le fichier ou filmer son écran. Le site ne
  promet nulle part le contraire.
- **La référence affichée peut être retirée** : elle est posée par la page, pas gravée dans la vidéo. L'audio et la fiche PDF n'en ont pas.
- **Une mère peut prêter son compte.** Rien ne limite le nombre d'appareils. Mais la personne verrait aussi ses achats et ses informations.
- Un accès de groupe se partage aussi en lisant le texte à voix haute : seule la suspension arrête la suite.
- Avec un vrai service vidéo, une adresse déjà donnée restera valable jusqu'à dix minutes après une suspension ([comparaison-video.md](comparaison-video.md)).
- Le navigateur peut écrire l'adresse du site sur l'écran verrouillé, à côté du titre neutre. Rien ne permet de l'éviter.
- Le module en cours de lecture reste affiché dans la page déjà ouverte après une suspension, jusqu'au prochain chargement.
- La lecture écran verrouillé n'a pas été essayée sur un vrai téléphone. Le titre neutre et les commandes, oui, dans les navigateurs de test.
- `check:publication` vérifie qu'un relecteur et une date existent pour chaque module, pas que la relecture a eu lieu.

- **Une ancienne doula** garde ce qu'elle a lu, copié ou photographié. Son brouillon reste sur son appareil 7 jours, ou jusqu'à sa déconnexion. Une page déjà ouverte se ferme au plus tard
  20 secondes après.
- **Le lien de secours est le même à chaque rendez-vous.** Une mère qui le note peut revenir plus tard. Activer la salle d'attente de ce service, et changer de lien après un départ.
- Le bouton « Corriger » disparaît quand la doula a lu : une mère attentive peut le deviner. L'écran ne dit jamais « vu ».
- « Demander de l'aide » dépend d'un administrateur joignable. Ce n'est pas un service d'urgence, et l'écran le dit à la doula.
- La doula peut écrire ce qu'elle veut à une mère, y compris un lien dangereux si son compte est volé. Il s'affiche en entier, rien de plus.

- **Une notification affiche le nom du site.** Le système l'ajoute, comme le nom de l'expéditeur d'un e-mail. Rien ne permet de l'éviter.
- Le lien d'arrêt d'un e-mail transféré permet à une autre personne d'arrêter le message de la semaine. Rien d'autre.
- Le jeton de désinscription en un geste est dans l'adresse, comme le veut la norme : l'étape 13 ne doit pas garder les adresses complètes dans le journal de Caddy.
- Sa doula devine qu'il s'est passé quelque chose. Elle ne sait pas quoi.
- Une page déjà ouverte sur un autre appareil garde son ancien contenu jusqu'au prochain changement de page.
- **Pas encore essayé :** un vrai iPhone, un vrai Android, une vraie notification, une vraie messagerie qui utilise l'en-tête de désinscription.

- **Contenus (10) :** l'approbation prouve qu'un compte de relecteur a cliqué, pas que la personne est vraiment soignante ou juriste : l'administrateur le vérifie avant d'inviter.
- Un administrateur malhonnête et patient peut inviter un faux relecteur et attendre un jour. S'il est seul administrateur, personne d'autre n'est prévenu. Deux administrateurs valent mieux qu'un.
- Les articles, les avis et les profils n'ont pas de limite de fréquence propre : la limite par compte suffit pour une petite équipe.
- Un avis demande la date de l'accord écrit. Le site ne peut pas vérifier que cet accord existe.
- L'inspection d'un PDF cherche ce qui est connu. Elle ne remplace pas un antivirus.

- **Textes des e-mails modifiables (12B) :** un administrateur ne peut y mettre ni lien, ni adresse, ni balise, et doit garder les mots entre accolades. Connexion, sécurité,
  pause et urgences ne se changent que dans le code. Un numéro de téléphone écrit en chiffres passe encore. Chaque changement demande une preuve récente et laisse une trace, sans le texte.
- **Compte gratuit (12B) :** quelqu'un peut faire partir un e-mail d'inscription vers l'adresse d'une autre personne, avec le prénom de son choix. Mêmes délais que la connexion.
- « Pas adapté », noté par une doula, n'est pas dit à la mère à l'écran. La date et la note facultative figurent dans son export.

- **Appels vidéo (12C) :** rien n'empêche une personne d'enregistrer son écran ou de filmer. Le site ne promet pas le contraire.
- Qui contrôle notre serveur pourrait écouter un appel. Il n'est pas chiffré de bout en bout.
- Une personne dont l'accès vient d'être retiré peut rester jusqu'à 25 secondes. Worker arrêté, elle reste jusqu'à la fin.
- LiveKit donne aux participantes d'un groupe leur prénom et rien d'autre. Mais les navigateurs peuvent voir l'adresse IP de **notre** serveur, jamais celle d'une autre mère.
- Avec le lien de secours, tout se passe chez un autre service : nos règles n'y valent plus.
- **Un enregistrement téléchargé** n'est plus protégé. Effacé dans le site, il reste, chiffré, dans les anciennes sauvegardes.
- Si une cliente change de doula, l'événement ajouté à l'agenda de l'ancienne y reste : elle l'efface elle-même.
- **Pas encore essayé :** un vrai téléphone, un réseau fermé, TURN, un groupe sur un vrai réseau. WebKit sous Linux n'a pas WebRTC : l'image et le son n'y sont pas testés.

### Ce qui reste devinable

- **Connexion :** réponse, durée et écran identiques, compte connu ou non.
- **Réservation :** même réponse et même durée. Mesure du 29 décembre 2026 : avant, une seule demande chronométrée suffisait à deviner juste dans 92 % des
  cas ; après, 53 %, presque le hasard.
- **Par les heures libres :** fermé à l'étape 12C. L'heure demandée disparaît quinze minutes, que l'adresse soit connue ou non, puis l'appel n'existe
  qu'après la confirmation.
- L'e-mail reçu, lui, dit la vérité : c'est voulu, seule la propriétaire de la boîte le lit.

### Autres limites

- Les pages publiques, la connexion, la réservation, l'invitation et l'administration sont testées dans Chromium, Firefox et WebKit, le moteur de Safari, à chaque étape. WebKit sous
  Linux n'est pas Safari : rien n'a été essayé sur un vrai iPhone. L'essai d'injection de script n'est joué que dans Chromium.
- Safari refuse les cookies `Secure` en http, même en local : il ne peut pas se connecter sur `http://127.0.0.1:3000`. Les cookies ne
  changent pas pour autant.
- Les tests e2e passent par Caddy en https, avec un certificat de test gardé en mémoire et accepté par Playwright pour cette
  seule adresse. Les vrais certificats et le réglage TLS du serveur restent à vérifier.
- `pnpm check:publication` et « Avant de publier » lisent la même base. L'état « noindex » est relu à chaque visite : il tombe seul quand plus rien ne manque.
- La vraie erreur 500 a été vérifiée à la main, le 23 décembre 2026, sur une copie avec une route
  piégée. Les tests automatiques couvrent la fonction, pas ce trajet complet.
- Une erreur qui échappe à toute requête arrête le programme, avec une ligne qui donne son type et son emplacement, jamais son message
  (`server/utils/uncaught.ts`). Il faudra le relancer automatiquement à la mise en ligne, le site comme `pnpm worker`.
- L'adresse `/api/health` est publique. Elle dit seulement si le service répond.

## 5. Attaques essayées

Les 25 et 26 décembre 2026, sur la version de production construite en local. Les essais sont rejoués par
`pnpm test:e2e` (`attacks.api.spec.ts`, `auth.api.spec.ts`, `account.api.spec.ts`, `booking.api.spec.ts`, `rights.api.spec.ts`, `outage.api.spec.ts`, `sales.api.spec.ts`, `program.api.spec.ts`, `follow.api.spec.ts`, `pause.api.spec.ts`, `contents.api.spec.ts`) et `pnpm test`
(`tests/db/`). C'est la relecture de la personne qui a écrit le code, pas un audit extérieur.

| Attaque | Résultat | Correction |
| --- | --- | --- |
| Mesurer la durée des réponses pour trouver les comptes | **Trouvé :** la requête envoyée juste après une demande durait 1,6 ms de plus si le compte existait | L'e-mail part après une attente aléatoire. Écart mesuré ensuite : 1 ms au plus, tantôt dans un sens, tantôt dans l'autre |
| Ouvrir une session pendant « déconnecter tous mes appareils » | **Trouvé en relisant :** elle pouvait sortir de la liste et échapper à la coupure suivante | Coupure en une seule opération dans Redis |
| Lire l'e-mail saisi dans le navigateur | **Trouvé en relisant :** Nuxt pouvait l'écrire dans `sessionStorage` en rechargeant une page | Valeur gardée hors de l'état de Nuxt |
| Activer deux applications en même temps | Une seule passe, mais l'autre recevait une erreur 503 | Refus normal, qui renvoie à la connexion |
| 30 adresses déformées (`//`, `..`, `%61pi`, majuscules, `;x`, `_payload.json`, `__nuxt_error`) | Aucune donnée, avec ou sans session | Aucune |
| En-têtes `X-Original-Url`, `X-HTTP-Method-Override`, `X-Forwarded-Host` | Ignorés ; le lien garde la bonne adresse | Aucune |
| Changer `X-Forwarded-For` pour éviter la limite | Ignoré sans proxy déclaré ; avec un proxy, seule compte l'adresse qu'il ajoute | Aucune |
| 50 codes en même temps, puis 60 essais de double authentification | 5 comptés dans chaque cas, le reste refusé | Aucune |
| Utiliser le lien et le code 50 fois en même temps | Une seule connexion | Aucune |
| Code dans un autre navigateur, code d'une autre demande | Refusé | Aucune |
| Remplir les trois places d'une mère et user ses codes | Son lien marche toujours | Aucune |
| Passer de l'activation à la vérification, ou sauter l'étape | Refusé | Aucune |
| Rejouer un code TOTP ou un code de secours | Refusé, même 20 fois en même temps | Aucune |
| Imposer un identifiant de session, utiliser l'empreinte ou un autre cookie | Refusé | Aucune |
| Requête depuis un autre site, sous-domaine ou `Origin: null` | 403 sur chaque route qui modifie | Aucune |
| Retour après connexion vers `//autre.fr`, `/\autre.fr`, `javascript:` | Ramené à l'accueil | Aucune |
| Adresse e-mail avec virgule, retour à la ligne ou `Bcc` | 400, aucun e-mail | Aucune |
| Couper, puis bloquer Redis | 503 sur tout ce qui est privé, pages publiques ouvertes | Aucune |
| Chercher e-mail, IP, code, jeton ou secret dans le journal | Rien trouvé | Aucune |
| **« Mon compte » (3F)** | | |
| Demander un changement d'adresse depuis une session volée, avant que la mère ferme les autres appareils | **Trouvé :** la demande restait en attente | Fermer les autres appareils l'annule aussi |
| Confirmer son identité pendant l'activation | **Trouvé en relisant :** la clé affichée n'était plus la bonne | La clé suit la nouvelle session |
| Ajouter `role`, `userId`, `email`, `stripeCustomerId` ou `__proto__` à une requête | 400, rien n'est écrit | Aucune |
| Viser le compte d'une autre par l'adresse, un en-tête ou l'identifiant d'un appareil | Sans effet ; un appareil d'une autre reçoit la même réponse qu'un appareil inconnu | Aucune |
| Demander une adresse déjà prise, ou la prendre entre l'envoi et le clic | Même réponse que pour une adresse libre ou un lien expiré | Aucune |
| Ouvrir le lien de changement sans session, ou avec celle d'une autre | Refusé, et le lien reste valable pour la bonne personne | Aucune |
| Se connecter avec un ancien lien resté dans l'ancienne boîte | Refusé | Aucune |
| Utiliser le code de vérification comme code de connexion, ou dans une autre session | Refusé | Aucune |
| Confirmer par e-mail alors que l'application est active | Refusé : aucun e-mail ne part | Aucune |
| Retirer l'accord et enregistrer une date en même temps, 10 fois | Jamais une date sans accord | Aucune |
| Lire une session au moment où elle est fermée, 20 fois | Elle ne se rouvre pas | Aucune |
| Retirer la double authentification de la doula, exporter ou supprimer son compte par la route des mères | 403 | Aucune |
| Répéter chaque action sensible | Bloquée après la limite | Aucune |
| **Site public (4)** | | |
| Chercher les adresses privées dans le HTML public | **Trouvé :** pour la page sans JavaScript, Nuxt écrivait la liste de toutes les adresses et préchargeait les liens survolés | `speculationRules` coupé dans `nuxt.config.ts`, avec un test |
| En-têtes `Host` et `X-Forwarded-Host` falsifiés | L'adresse canonique, l'image de partage, le sitemap et `robots.txt` gardent l'adresse de la configuration | Aucune |
| Script, `//autre.fr` ou valeur inconnue dans les paramètres | Rien n'entre dans une balise ni dans un lien | Aucune |
| Lire une adresse privée dans `robots.txt` ou le sitemap | Aucune n'y figure ; les pages privées répondent « noindex » | Aucune |
| Derrière Caddy : `X-Forwarded-For`, `X-Real-IP` ou `Forwarded` falsifiés pour éviter la limite (4B) | Ignorés, la limite s'applique : Caddy écrit la vraie adresse | Aucune |
| Derrière Caddy : `Host` inconnu, `Origin` en http, sur un autre port ou un autre domaine (4B) | Le site n'est pas atteint, ou 403 | Aucune |
| Suivre chaque lien des pages publiques | Aucun lien mort ; les liens externes ont `noopener noreferrer` | Aucune |
| **Appel découverte (5)** | | |
| Réserver avec l'adresse d'une autre pour savoir si elle a un appel | **Trouvé :** l'heure demandée restait libre à l'écran, puis le redevenait trop tôt | Un leurre l'occupe jusqu'à son heure |
| La même chose, avec deux demandes au même moment | **Trouvé en relisant :** deux « oui » si l'adresse avait déjà un appel, « oui » et « prise » sinon | Leurre posé sous le même verrou que l'appel |
| Accumuler des leurres, que la doula ne voit pas, jour après jour | **Trouvé en relisant :** l'agenda pouvait se remplir | 12 leurres au plus à la fois |
| Garder un ancien lien d'appel dans une boîte e-mail quittée | **Trouvé en relisant :** il marchait encore après le changement d'adresse | Liens effacés, un lien neuf part à la nouvelle adresse |
| Changer d'e-mail alors qu'un appel a été pris avec une autre adresse | **Trouvé en relisant, mineur :** cet appel passait aussi à la nouvelle adresse | Seuls les appels pris avec l'ancienne adresse du compte suivent |
| Changer l'heure dans la requête : décalée, passée, trop proche, trop loin, hors horaires | 409, rien n'est écrit | Aucune |
| Ajouter `role`, `userId`, `status` ou un message, mettre une adresse de site dans le prénom | 400 | Aucune |
| Cinq personnes sur la même heure, au même moment | Une seule réussit | Aucune |
| Robot : même IP, même e-mail, puis tout changé à chaque fois | Bloqué après la limite ; au plus 12 appels, et la doula est prévenue | Aucune |
| Lien d'une autre, inconnu, réutilisé, après l'appel, ou jeton dans l'adresse | Refusé ; chaque lien ne touche que son appel | Aucune |
| Lire, annuler ou noter l'appel d'une autre doula, ou y entrer comme mère | 404 ou 403 | Aucune |
| Lien visio en http ou `javascript:` | 400 | Aucune |
| Chercher prénom, e-mail, numéro ou jeton dans le journal | Rien trouvé | Aucune |
| Arrêter le processus d'envoi, vider Redis, lancer deux processus | Chaque message part une fois ; aucun après une annulation | Aucune |
| **Administrateur et plusieurs doulas (5B)** | | |
| Compte de doula volé : changer le lien visio, envoyé ensuite aux mères | **Trouvé en relisant :** une simple session suffisait | Vérification récente demandée, à l'installation aussi, et ligne au journal |
| Compte de doula volé : écrire « www.piege.fr » dans le mot d'annulation | **Trouvé en relisant :** le texte partait tel quel par e-mail | Adresses et liens refusés, points et lettres Unicode ressemblants compris |
| Compte de doula volé : prendre « piege.fr » comme prénom, désormais public | **Trouvé en relisant :** accepté | Même règle que pour les réservations : ni chiffre, ni point |
| Voir, annuler ou noter l'appel, le groupe ou la cliente d'une autre doula, par la page, l'API ou un identifiant deviné | 404, réponse identique à celle d'un identifiant inventé | Aucune |
| Appeler les actions d'administrateur comme mère ou comme doula, avec de vrais identifiants | 403 | Aucune |
| Lire messages, plans, notes et dates comme administrateur, sur toutes ses pages et routes | Rien trouvé | Aucune |
| Ajouter `role`, `staffStatus` ou `id` à une requête | 400, rien n'est écrit | Aucune |
| Invitation expirée, réutilisée, remplacée, ou jeton inventé | Même refus | Aucune |
| Inviter une mère, une doula active ou un administrateur | Refusé, aucun e-mail | Aucune |
| Inviter ou réinitialiser depuis une session de plus de 10 minutes | 403 | Aucune |
| Réinitialiser le second facteur d'un autre administrateur ou d'une mère | 404 | Aucune |
| Continuer à travailler après la désactivation, ou se reconnecter | 401 ; aucun lien ne part | Aucune |
| Réserver auprès d'une doula arrêtée pendant que la page est ouverte | Une autre doula est proposée, rien n'est réservé sans accord | Aucune |
| Désactiver ou effacer le dernier administrateur, même en base | Refusé | Aucune |
| Modifier ou effacer une ligne du journal en base | Refusé | Aucune |
| **Vente (6A) : payer moins, payer une fois pour deux, voir les achats des autres** | | |
| Payer pendant que l'administrateur arrête la doula d'un suivi individuel | **Trouvé en relisant :** l'accès s'ouvrait chez une doula sans compte actif | Compte de la doula relu sous verrou ; aucun accès, remboursement à faire |
| Payer pendant l'annulation de la vente | **Trouvé en relisant :** l'administrateur était prévenu, pas la mère | E-mail « il y a un souci » envoyé aussi |
| Envoyer une notification sur un site sans prestataire | **Trouvé en relisant :** erreur 500 | 404, et aucune proposition ne part tant que les ventes sont fermées |
| Ajouter un prix, une devise, une offre, un nombre d'échéances ou une adresse de retour à la requête | 400 | Aucune |
| Baisser ou monter le prix de l'offre après l'envoi | Le prix de la proposition reste | Aucune |
| Quatre clics en même temps, deux retours, deux notifications | Une commande, un paiement, un accès, un e-mail | Aucune |
| Notification fausse, vieille de six minutes, modifiée ou rejouée | 400, ou 200 sans effet | Aucune |
| Notification bien signée alors que rien n'est payé | 200, rien ne s'ouvre | Aucune |
| Revenir sur la page « ok » sans avoir payé | La page attend, rien ne s'ouvre | Aucune |
| Deux mères sur la dernière place | Une seule paie | Aucune |
| Partager son lien une fois payé, ou inventer un lien | « C'est confirmé » sans nom ni e-mail ; ou « ce lien ne marche pas » | Aucune |
| Lire ou payer l'échéance d'une autre mère | 404, réponse identique à celle d'un identifiant inventé | Aucune |
| Rembourser deux fois, plus que le montant, ou zéro | Refusé par le code et par la base | Aucune |
| Écrire une raison de santé dans un remboursement | 400 | Aucune |
| Doula : proposer à la cliente d'une autre, rembourser, exporter, annuler, changer de doula | 404 ou 403 | Aucune |
| Lire les participantes ou le lien visio d'un groupe ouvert | Absents de la réponse | Aucune |
| Démarrer le paiement simulé sur `https://exemple.fr` | Le site refuse de démarrer | Aucune |
| **Programme (7) : le voir sans payer, ou le partager à tout le monde** | | |
| Ouvrir module, vidéo, audio, fiche et sous-titres sans achat, suspendue, remboursée, expirée, trop tôt ou avec un autre groupe | 403 partout ; ni texte, ni adresse dans la réponse | Aucune |
| Lire le résumé d'un module fermé dans la réponse de l'accueil | **Trouvé en relisant :** le résumé partait, sans être affiché | Avant l'ouverture : titre et date seulement |
| Donner son adresse de fichier à une amie qui a payé aussi, à la doula, ou sans compte | 404 ou 401 | Aucune |
| Changer le module, le fichier, la qualité ou la date de fin dans l'adresse | 404 | Aucune |
| Garder l'adresse après une suspension, pendant la lecture | 403 au morceau suivant | Aucune |
| Demander `media-local/demo.mp3` en direct | 404 | Aucune |
| Écrire du code dans le titre, le texte ou les sous-titres d'un module | Affiché tel quel, rien ne s'exécute | Aucune |
| Chercher la progression d'une mère comme doula ou administrateur, avec son identifiant | Rien trouvé | Aucune |
| Deviner une mère avec les totaux, un jour après l'autre | Arrondi par cinq, rien sous cinq | Aucune |
| Lire un module non relu, ou démarrer les médias locaux, sur `https://exemple.fr` | « En préparation » pour tous ; le site refuse de démarrer | Aucune |
| Enregistrer sa première position depuis deux appareils au même instant | **Trouvé par un test :** erreur pour l'un des deux | Création sans conflit, la position la plus récente reste |
| **Suivi (8) : une ancienne doula curieuse, une sauvegarde volée** | | |
| Doula A : lire, écrire, marquer lu, noter, déplacer, annuler ou rouvrir chez la cliente ou le groupe de B | 404, réponse identique à celle d'un numéro inventé | Aucune |
| Ancienne doula, même session, la seconde d'après | 404 partout, anciens échanges compris | Aucune |
| Nouvelle doula : ouvrir les anciens échanges sans accord, ou après son retrait | 404 ; l'écran ouvert se vide | Aucune |
| Accord donné, puis message écrit à une autre doula, puis retour à la première | **Trouvé par la revue automatique :** l'ancien accord couvrait le nouveau message | L'accord ne vaut que pour ce qui existait ce jour-là |
| Mère : partager avec une doula qui n'est pas la sienne | Refusé | Aucune |
| Lien visio 16 minutes avant, après la fin, suspendue, ou d'un autre groupe : pages et réponses | Absent partout | Aucune |
| Réserver hors des heures, après la fin d'accès, suspendue, ou déplacer le rendez-vous d'une autre | Refusé | Aucune |
| Envoyer trois fois le même message en même temps | Un seul message | Aucune |
| Balise, script, caractère invisible, texte trop long ou vide | Affiché comme du texte, ou 400 | Aucune |
| Administrateur : chercher un message dans les tables, Redis, les pages, l'e-mail et la sortie du site | Rien trouvé | Aucune |
| Lire une sauvegarde sans la clé | Aucun texte de message. Tout le reste est lisible, voir « Messages » | Sauvegardes à chiffrer aussi (étape 13) |
| Recopier un message chiffré chez une autre mère | Il ne s'ouvre pas | Aucune |
| Démarrer avec une clé absente, puis fausse | Refus de démarrer ; puis 503 sur les messages seulement, rien d'écrit | Aucune |
| Corriger un message pendant que la doula lit la page | **Trouvé en relisant :** la correction restait « non lue » pour toujours | La page le marque à nouveau |
| **Pause et message de la semaine (9) : lever la pause, trouver la raison, envoyer quand même** | | |
| Doula, autre doula, administrateur, autre mère : lire, poser ou lever la pause | 403 ; une autre mère ne touche que la sienne | Aucune |
| Glisser une raison dans la demande de pause | 400 | Aucune |
| Lire la pause avec une session qui attend encore son second code | **Trouvé par une relecture :** `/api/session` la donnait | `getAuth()` ne la donne qu'après la connexion complète. Testé |
| Pause une seconde avant l'envoi, pendant l'envoi, après un arrêt du processus | Rien ne part | Aucune |
| Pause pendant la préparation d'un prélèvement | Le prestataire n'est pas appelé | Aucune |
| Demander la pause sur un serveur très chargé | **Trouvé par un test :** une demande a échoué une fois | L'essentiel est écrit seul, en premier, avec plus de patience ; la page réessaie une fois |
| Outil qui visite les liens de l'e-mail | Rien ne s'arrête | Aucune |
| Adresse de notification vers `127.0.0.1`, un autre port, un domaine ressemblant | 400 | Aucune |
| Chercher une page privée dans la mémoire du service worker, connexion coupée | Seulement la page des numéros | Aucune |
| **Contenus (10) : le compte d'un administrateur est volé** | | |
| Écrire un script, une balise, `javascript:` ou un lien `http` dans un article | 400, ou affiché comme du texte ; rien ne s'exécute | Aucune |
| Publier un texte de santé en brouillon, envoyé, ou corrigé d'une virgule après l'approbation | Refusé par le site, puis par la base | Aucune |
| L'approuver soi-même, ou écrire l'état « approuvé » dans la requête | 403, puis 400 | Aucune |
| Inviter un complice comme relecteur, puis publier sur son approbation | Refusé pendant un jour ; chaque administrateur reçoit un e-mail | Le délai laisse le temps d'agir, il n'empêche pas tout |
| Même complice, sur un texte écrit dans le code | **Trouvé en relisant :** son approbation comptait tout de suite dans « Avant de publier » | Elle attend un jour aussi |
| Renvoyer un profil de doula pendant que l'administrateur le lit | **Trouvé en relisant :** le texte jamais lu partait en ligne | La mise en ligne porte la version exacte qu'il a sous les yeux. Testé |
| Arrêter un relecteur douteux, puis publier ce qu'il avait approuvé | **Trouvé par la revue automatique :** son approbation restait valable | Ce qui n'est pas en ligne repart en relecture ; la mise en ligne vérifie que la personne relit toujours |
| Complice qui approuve à nouveau un texte déjà en ligne | **Trouvé par la revue automatique :** son nom remplaçait celui du vrai relecteur | Le nom affiché reste celui de la dernière approbation valable. Arrêté pendant son premier jour, il ne compte jamais |
| Envoyer un morceau de fichier pendant le contrôle | **Trouvé par la revue automatique :** le fichier contrôlé pouvait changer | Le contrôle porte sur une copie, publiée elle-même |
| Cacher un script dans un PDF : dictionnaire très long, faux début d'objet, deux procédés, fausse fin | **Trouvé par la revue automatique** | Fichier lu mot à mot ; ce qui n'est pas compris est refusé. L'en-tête d'un paquet d'objets n'a qu'une forme acceptée. Trente-trois pièges testés, et de vrais PDF de Chrome, LibreOffice et Ghostscript acceptés. Ce n'est pas un antivirus |
| Publier, retirer, inviter, sans code récent | Refusé, un code est demandé | Aucune |
| Envoyer un SVG nommé `photo.jpg`, un fichier trop gros, un PDF avec script | Refusé d'après les octets, pas d'après le nom | Aucune |
| Deviner l'adresse de l'image d'un brouillon, ou la garder après le retrait | 404. Une copie peut rester une heure dans un navigateur | Aucune |
| Relecteur : lire un brouillon, l'autre domaine, une cliente, un appel, une vente | 404 ou 403 | Aucune |
| Retirer ou vider un numéro d'urgence | Refusé, la dernière version approuvée reste | Aucune |
| **Mon carnet (11) :** lire, changer, partager ou supprimer le plan d'une autre mère | La même réponse que pour un numéro inventé, au mot près | Aucune |
| Doula sans partage, ancienne doula, administrateur, relecteur | 404, ou 403 selon le rôle | Aucune |
| Lire encore après l'arrêt du partage, avec la même session | Plus rien à la demande suivante | Aucune |
| Partager avec une doula qui n'est pas la sienne | 409 | Aucune |
| Balise dans une réponse, numéro de téléphone `javascript:`, texte trop long, date impossible | Texte affiché tel quel, ou 400 | Aucune |
| Chercher un texte du carnet dans la sortie du site, Redis, l'e-mail de rappel | Rien | Aucune |
| Ouvrir le site avec une mauvaise clé | 503, rien d'écrit, le reste du site marche | Aucune |

| **Étape 12 : audit complet** | | |
| Fermer l'agenda d'une doula avec 12 fausses réservations | **Trouvé (moyen)** | 5 appels par adresse IP et par jour. Réduit, pas supprimé |
| Faire pause puis reprendre, encore et encore, pour ne jamais payer | **Trouvé (moyen)** | Une pause courte ou répétée ne recule que de sa durée. Testé |
| Continuer le programme pendant la pause, par l'API | **Trouvé (moyen)** | Fermé par le serveur. Testé |
| Mettre en ligne en oubliant `TRUSTED_PROXIES` : une personne bloque la connexion de toutes | **Trouvé (moyen)** | Le site refuse de démarrer. Testé |
| Bloquer PostgreSQL sans le couper | **Trouvé (moyen) :** les pages attendaient sans fin | Arrêt après 15 secondes, puis 503. Testé |
| Chronométrer une réservation pour savoir si l'adresse a un appel | **Trouvé (moyen) :** 92 % de bonnes réponses | Réponse par paliers de 300 ms. Testé |
| Doula : mettre une séance en 2099 pour prolonger un accès | **Trouvé (faible)** | 366 jours au plus. Testé |
| Lire un carnet volé sans limite de vitesse | **Trouvé (faible)** | 600 lectures par heure |
| Empêcher quelqu'un de réserver en usant sa limite d'e-mail | **Trouvé (faible)** | Limite liée aussi à l'adresse IP |
| Relecteur : ouvrir un fichier jamais envoyé en relecture | **Trouvé (faible)** | Seulement les fichiers de la version envoyée ou en ligne. Testé |
| Ouvrir `/paiement-test` sur un vrai site | **Trouvé (faible) :** la page s'affichait, sans rien permettre | 404. Testé |
| Export : accord pour la carte et contestations absents | **Trouvé (faible)** | Ajoutés. Testé |
| Deviner par les leurres ; répéter les e-mails de connexion | **Trouvés (faibles)** | Gardés : voir la partie 4 |
| Deux workers en même temps, 80 e-mails dus | 80 partis, aucun double | Aucune |
| Contester un paiement déjà remboursé en entier | Signalé, aucun argent rendu deux fois | Aucune. Testé |
| Retirer l'accord du carnet pendant une écriture, dans un autre onglet | Rien ne reste écrit | Aucune. Testé |

| **Étape 12C : appels, agenda, rappels** | | |
| Demander un appel avec l'adresse d'une autre, en espérant qu'elle ouvre le lien | **Trouvé (moyen) :** le lien réservait avec le numéro de l'attaquant | Ouvert ailleurs, le lien ne réserve rien : la mère relit et confirme. Testé |
| Entrer dans la salle d'une autre mère, d'une autre doula, comme administrateur, trop tôt, trop tard, sans la doula | 404, 403 ou 409, jamais un jeton | Aucune. Testé |
| Garder un jeton et s'en servir plus tard, ou pour une autre salle | Refusé par LiveKit | Aucune. Testé |
| Se servir d'un jeton de mère ou de doula pour administrer LiveKit | Refusé | Aucune. Testé |
| Fausse annonce de LiveKit, annonce rejouée, en retard ou modifiée | 401, ou sans effet | Aucune. Testé |
| Revenir après avoir été sortie par la doula | Refusé, en rechargeant aussi | Aucune. Testé |
| Contourner cette sortie par le lien de secours | **Trouvé en relisant (faible) :** le lien restait affiché | Il disparaît. Testé |
| Activer les rappels d'un téléphone comme administrateur ou relecteur | **Trouvé (faible) :** réponse trop vague, 404 au lieu d'un refus | 403. Testé |
| Accepter un enregistrement à la place de la mère, après deux minutes, ou deux fois | Refusé, un seul fichier | Aucune. Testé |
| Écouter l'enregistrement d'une autre, comme ancienne doula, comme administrateur | 404 ou 403 | Aucune. Testé |
| Modifier, raccourcir ou échanger un fichier chiffré | Il ne s'ouvre pas | Aucune. Testé |

Non essayé : attaque depuis plusieurs machines, Safari sur un vrai iPhone, réseau fermé et TURN, vrai fournisseur
d'e-mails, Caddy sur le vrai serveur, outil d'analyse automatique (ZAP, Burp).
