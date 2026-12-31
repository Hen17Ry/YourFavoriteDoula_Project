# ASVS 5.0.0, niveau 2 : relevé de l'étape 12

Fait le 29 décembre 2026, sur le code local. 210 exigences des niveaux 1 et 2. Le texte exact est dans l'[ASVS](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release).

« Conforme » veut dire : vérifié ici, par le test cité, un essai ou une lecture du code. C'est la relecture de la personne qui a écrit le code. **Ce n'est ni une certification, ni un audit extérieur.**

| État | Nombre |
| --- | --- |
| Conforme | 133 |
| Écart | 15 |
| À vérifier sur le serveur | 18 |
| Non applicable | 44 |

Les chapitres V9 (jetons autonomes), V10 (OAuth) et V17 (WebRTC) ne sont pas dans ce compte, fait avant les appels vidéo. V9 et V17 s'appliquent depuis l'étape 12C : leur état
est dans [securite.md](securite.md), « Appels vidéo (12C) ».

## Les écarts

| Exigence | Pourquoi |
| --- | --- |
| V5.4.3 | Pas d'antivirus. Seule l'équipe envoie des fichiers, les images sont recréées et les PDF inspectés |
| V6.3.3 | Obligatoire pour l'équipe, au choix pour les mères |
| V6.4.4 | L'identité se vérifie hors du site, par une personne. Aucune preuve n'est demandée par l'application |
| V6.6.2 | Code lié au navigateur, lien non : il s'ouvre sur un autre appareil |
| V7.1.2 | Pas de nombre maximal d'appareils |
| V7.4.5 | Un clic pour une doula ou un relecteur ; pour une mère, seulement `pnpm mfa:reset` sur le serveur |
| V7.5.2 | Fermer ses appareils ne redemande pas de code, pour couper un intrus tout de suite |
| V11.1.1 | Clés listées dans `securite.md`, mais aucune date de renouvellement décidée |
| V11.2.2 | `MESSAGE_KEY` se change sans perte ; changer `TOTP_KEY` oblige à réactiver chaque application |
| V14.2.4 | Durées non validées, sauvegardes pas encore chiffrées |
| V14.3.1 | Brouillons effacés à la déconnexion, mais pas quand la session expire seule |
| V14.3.3 | Brouillon de message gardé 7 jours sur l'appareil |
| V15.1.2 | `pnpm-lock.yaml`, sans inventaire SBOM |
| V16.1.1 | Événements listés dans le code ; lieu et durée de garde à décider |
| V16.4.3 | Aucune alerte ni copie ailleurs. Sentry est prévu au cahier des charges, absent du code |

Les écarts V6.3.3, V6.6.2, V7.1.2, V7.5.2 et V14.3.3 sont des choix, expliqués dans [securite.md](securite.md), partie 4. Les autres attendent une décision ou l'étape 13.

## V1. Encodage et nettoyage

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V1.1.1 | 2 | Conforme | Adresse nettoyée une seule fois avant le routage (`0.address.ts`) ; 30 adresses déformées dans `attacks.api.spec.ts` |
| V1.1.2 | 2 | Conforme | Vue échappe au moment d'afficher ; aucun `v-html` |
| V1.2.1 | 1 | Conforme | `contents.api.spec.ts`, `follow.api.spec.ts`, `program.api.spec.ts` : balises affichées comme du texte |
| V1.2.2 | 1 | Conforme | `isSafeHref()` : `tests/unit/contents.spec.ts` |
| V1.2.3 | 1 | Conforme | Données structurées : `<` réécrit. Code lu, pas de test dédié |
| V1.2.4 | 1 | Conforme | Prisma. Aucune requête « Unsafe » dans `server/` ni `worker/` (recherche) |
| V1.2.5 | 1 | Conforme | Aucune commande système lancée par le site ni le worker (recherche) |
| V1.2.6 | 2 | Non applicable | Pas de LDAP |
| V1.2.7 | 2 | Non applicable | Pas de XPath |
| V1.2.8 | 2 | Non applicable | Pas de LaTeX |
| V1.2.9 | 2 | Conforme | Les expressions construites viennent de listes fixes du code |
| V1.3.1 | 1 | Non applicable | Aucun HTML n'est accepté |
| V1.3.2 | 1 | Conforme | Pas d'`eval` ; la CSP l'interdit aussi |
| V1.3.3 | 2 | Conforme | `cleanText()`, `callNoteSchema`, `firstNameSchema` : `note.spec.ts` |
| V1.3.4 | 2 | Non applicable | Les SVG sont refusés, d'après les octets |
| V1.3.5 | 2 | Conforme | Un article est fait de blocs, sans langage de mise en forme |
| V1.3.6 | 2 | Conforme | Seules adresses venues de l'extérieur : les notifications, avec une liste (`push.spec.ts`) |
| V1.3.7 | 2 | Conforme | Modèles d'e-mails fixes, dans le code |
| V1.3.8 | 2 | Non applicable | Pas de Java |
| V1.3.9 | 2 | Non applicable | Pas de memcache |
| V1.3.10 | 2 | Non applicable | Pas de chaîne de format |
| V1.3.11 | 2 | Conforme | Retour à la ligne et `Bcc` dans une adresse : 400 (`attacks.api.spec.ts`) |
| V1.4.1 | 2 | Non applicable | Mémoire gérée par Node.js |
| V1.4.2 | 2 | Conforme | Entiers bornés par Zod et par la base |
| V1.4.3 | 2 | Non applicable | Mémoire gérée par Node.js |
| V1.5.1 | 1 | Non applicable | Aucun XML n'est lu |
| V1.5.2 | 2 | Conforme | JSON seulement, puis un schéma strict |

## V2. Validation et règles de métier

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V2.1.1 | 1 | Conforme | `securite.md`, partie 2 |
| V2.1.2 | 2 | Conforme | `securite.md` : appels, rendez-vous, ventes |
| V2.1.3 | 2 | Conforme | `securite.md` : tableaux des limites |
| V2.2.1 | 1 | Conforme | Zod strict sur chaque route ; un champ en plus répond 400 |
| V2.2.2 | 1 | Conforme | Tout est revérifié par le serveur : `booking.api.spec.ts`, `sales.api.spec.ts` |
| V2.2.3 | 2 | Conforme | Dates et fuseaux : `slots.spec.ts`. Séance à plus d'un an refusée depuis l'étape 12 |
| V2.3.1 | 1 | Conforme | Appel, proposition, paiement, accès : `sales.spec.ts` |
| V2.3.2 | 2 | Conforme | Solde, places, pauses répétées : `appointments.spec.ts`, `pause-payments.spec.ts` |
| V2.3.3 | 2 | Conforme | Transactions : `sales.spec.ts`, `stripe.spec.ts` |
| V2.3.4 | 2 | Conforme | Dernière place, même créneau, deux workers : `sales.spec.ts`, `calls.spec.ts` |
| V2.4.1 | 2 | Conforme | Limites par adresse IP, compte et doula. Sans CAPTCHA : voir « Ce qui reste devinable » |

## V3. Sécurité côté navigateur

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V3.2.1 | 1 | Conforme | `nosniff`, `Cross-Origin-Resource-Policy`, fichiers proposés au téléchargement |
| V3.2.2 | 1 | Conforme | Textes affichés comme du texte, dans trois moteurs |
| V3.3.1 | 1 | Conforme | `security.spec.ts`, `auth.api.spec.ts` |
| V3.3.2 | 2 | Conforme | `SameSite=Lax`, testé |
| V3.3.3 | 2 | Conforme | `__Host-`, testé |
| V3.3.4 | 2 | Conforme | `HttpOnly`, testé |
| V3.4.1 | 1 | Conforme | `security.spec.ts`, et essai avec une configuration de serveur |
| V3.4.2 | 1 | Conforme | Aucun en-tête CORS, testé |
| V3.4.3 | 2 | Conforme | CSP avec nonce, testé. Les styles en attribut restent permis |
| V3.4.4 | 2 | Conforme | Testé |
| V3.4.5 | 2 | Conforme | Testé |
| V3.4.6 | 2 | Conforme | Testé |
| V3.5.1 | 1 | Conforme | `Origin` et `Sec-Fetch-Site` sur chaque route qui modifie : `rights.api.spec.ts` |
| V3.5.2 | 1 | Conforme | Corps en JSON obligatoire, sinon 400 |
| V3.5.3 | 1 | Conforme | Aucune lecture ne modifie une donnée importante, testé |
| V3.5.4 | 2 | À vérifier sur le serveur | Ne rien héberger d'autre sur ce domaine |
| V3.5.5 | 2 | Non applicable | Pas de message entre domaines ; seulement entre onglets du site |
| V3.7.1 | 2 | Conforme | Aucune technologie abandonnée |
| V3.7.2 | 2 | Conforme | Retour limité au site, page de paiement seule exception : `attacks.api.spec.ts` |

## V4. API et serveur web

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V4.1.1 | 1 | Conforme | `Content-Type` et encodage sur chaque réponse |
| V4.1.2 | 2 | À vérifier sur le serveur | Redirection vers https : à régler dans Caddy |
| V4.1.3 | 2 | Conforme | En-têtes d'adresse IP falsifiés ignorés : `proxy.api.spec.ts`. À revoir sur le serveur |
| V4.2.1 | 2 | À vérifier sur le serveur | Caddy et Node.js à jour, à vérifier ensemble |
| V4.3.1 | 2 | Non applicable | Pas de GraphQL |
| V4.3.2 | 2 | Non applicable | Pas de GraphQL |
| V4.4.1 | 1 | Non applicable | Pas de WebSocket |
| V4.4.2 | 2 | Non applicable | Pas de WebSocket |
| V4.4.3 | 2 | Non applicable | Pas de WebSocket |
| V4.4.4 | 2 | Non applicable | Pas de WebSocket |

## V5. Fichiers

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V5.1.1 | 2 | Conforme | `securite.md`, « Envoi de fichiers » |
| V5.2.1 | 1 | Conforme | `contents.spec.ts` |
| V5.2.2 | 1 | Conforme | Type lu dans les octets : `contents.spec.ts` |
| V5.2.3 | 2 | Non applicable | Aucune archive n'est acceptée |
| V5.3.1 | 1 | Conforme | Fichiers hors du dossier public, images recréées |
| V5.3.2 | 1 | Conforme | Noms tirés au hasard ; `../` testé |
| V5.4.1 | 2 | Conforme | `program.api.spec.ts` |
| V5.4.2 | 2 | Conforme | Nom fixé par le serveur |
| V5.4.3 | 2 | **Écart** | Pas d'antivirus. Seule l'équipe envoie des fichiers, les images sont recréées et les PDF inspectés |

## V6. Authentification

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V6.1.1 | 1 | Conforme | `securite.md`, « Connexion » |
| V6.1.2 | 2 | Non applicable | Pas de mot de passe |
| V6.1.3 | 2 | Conforme | Lien, code, invitation : `securite.md` |
| V6.2.1 à V6.2.12 | 1 et 2 | Non applicable | Pas de mot de passe |
| V6.3.1 | 1 | Conforme | `login-requests.spec.ts`, `attacks.api.spec.ts` |
| V6.3.2 | 1 | Conforme | Site neuf : aucun compte (0 après l'installation) ; le seed refuse la production |
| V6.3.3 | 2 | **Écart** | Obligatoire pour l'équipe, au choix pour les mères |
| V6.3.4 | 2 | Conforme | Toute porte passe par `createSession()` et la double authentification si elle est active |
| V6.4.1 | 1 | Conforme | Invitation de 32 octets, 48 heures, une fois |
| V6.4.2 | 1 | Conforme | Aucune question secrète |
| V6.4.3 | 2 | Non applicable | Pas de mot de passe |
| V6.4.4 | 2 | **Écart** | L'identité se vérifie hors du site, par une personne. Aucune preuve n'est demandée par l'application |
| V6.5.1 | 2 | Conforme | Lien, code, TOTP et secours : une seule fois, testé en parallèle |
| V6.5.2 | 2 | Conforme | Codes de secours : scrypt et sel |
| V6.5.3 | 2 | Conforme | `node:crypto` |
| V6.5.4 | 2 | Conforme | 6 chiffres au moins |
| V6.5.5 | 2 | Conforme | 10 minutes ; 30 secondes pour le TOTP |
| V6.6.1 | 2 | Non applicable | Pas de SMS |
| V6.6.2 | 2 | **Écart** | Code lié au navigateur, lien non : il s'ouvre sur un autre appareil |
| V6.6.3 | 2 | Conforme | 5 codes par demande, 20 par jour |
| V6.8.1 | 2 | Non applicable | Pas de connexion par un autre service |
| V6.8.2 | 2 | Non applicable | Pas de connexion par un autre service |
| V6.8.3 | 2 | Non applicable | Pas de connexion par un autre service |
| V6.8.4 | 2 | Non applicable | Pas de connexion par un autre service |

## V7. Sessions

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V7.1.1 | 2 | Conforme | `securite.md`, « Sessions » |
| V7.1.2 | 2 | **Écart** | Pas de nombre maximal d'appareils |
| V7.1.3 | 2 | Non applicable | Pas de fédération |
| V7.2.1 | 1 | Conforme | Session relue dans Redis à chaque requête |
| V7.2.2 | 1 | Conforme | Jeton de référence, créé à chaque connexion |
| V7.2.3 | 1 | Conforme | 32 octets au hasard |
| V7.2.4 | 1 | Conforme | Nouvel identifiant à chaque étape : `sessions.spec.ts` |
| V7.3.1 | 2 | Conforme | 30 jours pour une mère, 1 heure pour l'équipe |
| V7.3.2 | 2 | Conforme | 90 jours, 12 heures pour l'équipe |
| V7.4.1 | 1 | Conforme | Testé |
| V7.4.2 | 1 | Conforme | Doula arrêtée, compte supprimé : testé |
| V7.4.3 | 2 | Conforme | Testé |
| V7.4.4 | 2 | Conforme | Bouton dans chaque espace |
| V7.4.5 | 2 | **Écart** | Un clic pour une doula ou un relecteur ; pour une mère, seulement `pnpm mfa:reset` sur le serveur |
| V7.5.1 | 2 | Conforme | Preuve de moins de 10 minutes : `account.api.spec.ts` |
| V7.5.2 | 2 | **Écart** | Fermer ses appareils ne redemande pas de code, pour couper un intrus tout de suite |
| V7.6.1 | 2 | Non applicable | Pas de fédération |
| V7.6.2 | 2 | Conforme | Ouvrir le lien ne connecte pas : il faut un bouton |

## V8. Autorisations

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V8.1.1 | 1 | Conforme | Tableau des droits, comparé au code |
| V8.1.2 | 2 | Conforme | `PRIVATE_LINES` dans `tests/rights.ts` |
| V8.2.1 | 1 | Conforme | `rights.api.spec.ts` : chaque route, chaque rôle |
| V8.2.2 | 1 | Conforme | `objects.api.spec.ts` : chaque objet, avec le vrai identifiant d'une autre |
| V8.2.3 | 2 | Conforme | Champs choisis un par un ; `role` ou `userId` ajouté : 400 |
| V8.3.1 | 1 | Conforme | Tout est décidé par le serveur |
| V8.4.1 | 2 | Conforme | Séparation entre doulas : `objects.api.spec.ts`, `several-doulas.spec.ts` |

## V11. Cryptographie

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V11.1.1 | 2 | **Écart** | Clés listées dans `securite.md`, mais aucune date de renouvellement décidée |
| V11.1.2 | 2 | Conforme | `securite.md`, « Les clés » |
| V11.2.1 | 2 | Conforme | `node:crypto` seulement |
| V11.2.2 | 2 | **Écart** | `MESSAGE_KEY` se change sans perte ; changer `TOTP_KEY` oblige à réactiver chaque application |
| V11.2.3 | 2 | Conforme | 256 bits |
| V11.3.1 | 1 | Conforme | AES-GCM seulement |
| V11.3.2 | 1 | Conforme | AES-256-GCM |
| V11.3.3 | 2 | Conforme | Texte modifié ou déplacé refusé : `message-key.spec.ts` |
| V11.4.1 | 1 | Conforme | SHA-256 |
| V11.4.2 | 2 | Non applicable | Pas de mot de passe |
| V11.4.3 | 2 | Conforme | HMAC-SHA-256 |
| V11.4.4 | 2 | Non applicable | Pas de clé tirée d'un mot de passe |
| V11.5.1 | 2 | Conforme | Jetons de 32 octets |
| V11.6.1 | 2 | Conforme | Clé des notifications : `node:crypto` |

## V12. Communications

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V12.1.1 | 1 | À vérifier sur le serveur | TLS du serveur |
| V12.1.2 | 2 | À vérifier sur le serveur | TLS du serveur |
| V12.1.3 | 2 | Non applicable | Pas de certificat client |
| V12.2.1 | 1 | À vérifier sur le serveur | `APP_URL` en http refusé hors de cette machine ; Caddy à vérifier |
| V12.2.2 | 1 | À vérifier sur le serveur | Vrai certificat |
| V12.3.1 | 2 | À vérifier sur le serveur | TLS exigé vers l'e-mail (`requireTLS`) et Stripe. Base et Redis : même machine, à confirmer |
| V12.3.2 | 2 | Conforme | Vérification par défaut jamais désactivée (recherche) |
| V12.3.3 | 2 | À vérifier sur le serveur | Base et Redis sur le réseau interne seulement |
| V12.3.4 | 2 | Non applicable | Aucun service interne en TLS |

## V13. Configuration

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V13.1.1 | 2 | Conforme | `pret-pour-deploiement.md`, « Services extérieurs » |
| V13.2.1 | 2 | À vérifier sur le serveur | Mot de passe de Redis à ajouter |
| V13.2.2 | 2 | À vérifier sur le serveur | Aujourd'hui, le site utilise le compte propriétaire de la base |
| V13.2.3 | 2 | À vérifier sur le serveur | Mots de passe neufs sur le serveur |
| V13.2.4 | 2 | Conforme | E-mail, Stripe, notifications : un fichier chacun, `stripe.spec.ts`, `push.spec.ts` |
| V13.2.5 | 2 | À vérifier sur le serveur | Pare-feu sortant à décider |
| V13.3.1 | 2 | À vérifier sur le serveur | Fichier `.env` du serveur, droits limités |
| V13.3.2 | 2 | À vérifier sur le serveur | Un seul compte système lit ce fichier |
| V13.4.1 | 1 | À vérifier sur le serveur | `/.git/config` répond 404 ici ; à refaire en ligne |
| V13.4.2 | 2 | Conforme | `/dev/design`, outils de Nuxt : 404 |
| V13.4.3 | 2 | Conforme | `/_nuxt/` : 404 |
| V13.4.4 | 2 | Conforme | TRACE : 403. À refaire derrière Caddy |
| V13.4.5 | 2 | Conforme | Seul `/api/health` est public, voulu |

## V14. Protection des données

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V14.1.1 | 2 | Conforme | `dossier-juriste.md`, à valider |
| V14.1.2 | 2 | Conforme | `dossier-juriste.md` et `securite.md`, à valider |
| V14.2.1 | 1 | Conforme | Jetons après le `#`. Exception voulue : l'arrêt des e-mails en un geste |
| V14.2.2 | 2 | Conforme | `privacy.api.spec.ts` : rien dans Redis |
| V14.2.3 | 2 | Conforme | `pages.spec.ts` : aucun autre site n'est appelé |
| V14.2.4 | 2 | **Écart** | Durées non validées, sauvegardes pas encore chiffrées |
| V14.3.1 | 1 | **Écart** | Brouillons effacés à la déconnexion, mais pas quand la session expire seule |
| V14.3.2 | 2 | Conforme | `no-store` partout, testé |
| V14.3.3 | 2 | **Écart** | Brouillon de message gardé 7 jours sur l'appareil |

## V15. Code et architecture

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V15.1.1 | 1 | Conforme | `securite.md`, « Dépendances », délais à valider |
| V15.1.2 | 2 | **Écart** | `pnpm-lock.yaml`, sans inventaire SBOM |
| V15.1.3 | 2 | Conforme | `securite.md`, « Ce qui coûte cher au serveur » |
| V15.2.1 | 1 | Conforme | `pnpm audit:deps` |
| V15.2.2 | 2 | Conforme | Limites, fichiers traités par morceaux, base coupée après 15 secondes : `outage.api.spec.ts` |
| V15.2.3 | 2 | Conforme | Faux paiement et maquettes absents d'un vrai site : `sales.api.spec.ts`, `security.spec.ts` |
| V15.3.1 | 1 | Conforme | `select` écrit à la main ; `objects.api.spec.ts` |
| V15.3.2 | 2 | Conforme | Notifications : redirection refusée. Stripe : adresse fixe |
| V15.3.3 | 2 | Conforme | Schémas stricts, testé |
| V15.3.4 | 2 | Conforme | `proxy.api.spec.ts`. Le site refuse de démarrer sans proxy déclaré |
| V15.3.5 | 2 | Conforme | TypeScript strict et Zod |
| V15.3.6 | 2 | Conforme | `__proto__` refusé : `account.api.spec.ts` |
| V15.3.7 | 2 | Conforme | Un paramètre répété n'est plus un texte : refusé. Code lu |

## V16. Journaux et erreurs

| Exigence | Niveau | État | Preuve |
| --- | --- | --- | --- |
| V16.1.1 | 2 | **Écart** | Événements listés dans le code ; lieu et durée de garde à décider |
| V16.2.1 | 2 | Conforme | Heure, événement, identifiant, empreinte de l'IP |
| V16.2.2 | 2 | Conforme | Heures en UTC. Horloge du serveur à synchroniser |
| V16.2.3 | 2 | À vérifier sur le serveur | Le site écrit seulement sur sa sortie |
| V16.2.4 | 2 | Conforme | Une ligne JSON par événement |
| V16.2.5 | 2 | Conforme | `privacy.api.spec.ts`, `safe-error.spec.ts` |
| V16.3.1 | 2 | Conforme | Testé |
| V16.3.2 | 2 | Conforme | Testé |
| V16.3.3 | 2 | Conforme | Testé |
| V16.3.4 | 2 | Conforme | `safe-error.spec.ts`, `outage.api.spec.ts` |
| V16.4.1 | 2 | Conforme | JSON et `getLogPath()` |
| V16.4.2 | 2 | À vérifier sur le serveur | Droits du fichier sur le serveur |
| V16.4.3 | 2 | **Écart** | Aucune alerte ni copie ailleurs. Sentry est prévu au cahier des charges, absent du code |
| V16.5.1 | 2 | Conforme | `security.spec.ts` |
| V16.5.2 | 2 | Conforme | `outage.api.spec.ts`, `stripe.spec.ts` |
| V16.5.3 | 2 | Conforme | `outage.api.spec.ts` |
