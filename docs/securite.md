# Sécurité

Référence de sécurité du projet, vérifiée en ligne le 23 décembre 2026. Elle complète le cahier des
charges et s'applique à toutes les étapes.

**Sources officielles**

- [OWASP Top 10:2025](https://owasp.org/Top10/2025/)
- [OWASP ASVS 5.0.0](https://github.com/OWASP/ASVS/releases/tag/v5.0.0_release), publié le 30 mai 2025,
  dernière version stable. Niveau visé : 2.
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/) : la fiche utile est nommée dans
  chaque règle.

**Ce document ne prouve pas la sécurité du site.** « Testé » veut dire qu'un test automatique existe et
passe. « À faire » veut dire que rien n'est encore vérifié. Aucun audit extérieur n'a eu lieu.

Étapes connues : 3A (ce document), 4 (site public), 6 (paiement), 8 (rendez-vous). Les autres sont
nommées par leur sujet, car leur numéro n'est pas fixé.

## 1. Les dix risques

| Risque | Pour ce projet | Règle | Test qui le prouve | Étape | État |
| --- | --- | --- | --- | --- | --- |
| **A01** Contrôle d'accès défaillant | Une mère lit les notes, plans ou messages d'une autre | Tout est refusé par défaut. Chaque requête en base filtre sur la propriétaire. | Pour chaque route : sans session, autre mère, mauvais rôle | Compte, puis chaque étape | À faire |
| **A02** Mauvaise configuration | Page d'erreur bavarde, maquettes en ligne, base ouverte sur Internet | En-têtes sur chaque réponse, rien d'inutile en production, base et Redis en local seulement | `tests/e2e/security.spec.ts` | 3A, puis mise en ligne | En-têtes, erreurs et maquettes : fait. Serveur : à faire |
| **A03** Chaîne d'approvisionnement | Un paquet npm piégé ou vulnérable | Versions fixées, `pnpm-lock.yaml` dans Git, scripts d'installation bloqués sauf liste, audit | `pnpm audit:deps` | 3A, puis chaque étape | Commande : faite. Automatisation : à faire |
| **A04** Échecs cryptographiques | Données de santé lues sur le réseau ou dans une sauvegarde volée | HTTPS partout, HSTS, jetons aléatoires stockés hachés, sauvegardes chiffrées | En-tête HSTS dans `security.spec.ts` | 3A, compte, mise en ligne | HSTS : fait. Reste : à faire |
| **A05** Injection | Une question à la doula contient du code qui s'exécute chez elle | Prisma, Zod, texte échappé par Vue, CSP avec nonce | « un script injecté est bloqué » dans `security.spec.ts` | 3A, puis chaque formulaire | CSP : fait. Formulaires : à faire |
| **A06** Conception non sûre | Deux clientes prennent la dernière place, ou un accès s'ouvre sans paiement | Règles de métier dans la base, verrous, scénarios d'abus testés | `tests/db/appointments.spec.ts`, `tests/db/constraints.spec.ts` | 2, 6, 8 | Solde et chevauchements : fait. Places et paiement : à faire |
| **A07** Échecs d'authentification | Lien de connexion deviné, réutilisé ou volé | Lien à usage unique de 10 minutes, même réponse si l'e-mail est inconnu, double authentification pour la doula | Lien expiré, déjà utilisé, trop de demandes | Compte | À faire |
| **A08** Intégrité des logiciels et des données | Faux message Stripe qui ouvre un accès | Signature vérifiée sur le corps brut, un événement traité une seule fois | Signature fausse, événement rejoué | 6 | À faire |
| **A09** Journalisation et alertes | Une attaque passe inaperçue, ou un journal révèle une donnée de santé | Événements de sécurité journalisés sans donnée personnelle, alerte sur les répétitions | `tests/unit/safe-error.spec.ts` | 3A, compte, mise en ligne | Erreurs : fait. Événements et alertes : à faire |
| **A10** Conditions exceptionnelles | Une panne de Redis ouvre l'accès, ou un paiement reste à moitié fait | En cas de doute, refuser. Tout ou rien dans une transaction. | `safe-error.spec.ts`, `body-limit.spec.ts` | 3A, compte, 6 | Erreurs et taille : fait. Pannes : à faire |

## 2. Règles précises

### Contrôle d'accès
Fiches : Authorization, Insecure Direct Object Reference Prevention, Mass Assignment.

- Une route est privée, sauf si elle figure dans une liste écrite de routes publiques.
- Le contrôle se fait dans le serveur, avant toute lecture. Masquer un bouton n'est pas une protection.
- La requête contient toujours l'identifiant de la session : `where: { id, userId: session.userId }`.
  Ne jamais lire la donnée puis comparer.
- Répondre 404, et non 403, pour la donnée d'une autre : son existence est déjà une information.
- La doula ne voit un plan ou une note que si la mère l'a partagé.
- Choisir les champs renvoyés avec `select`. Ne jamais renvoyer un objet Prisma entier.
- Les champs `role`, `userId` et les montants ne viennent jamais du navigateur.

### Sessions
Fiches : Session Management, Forgot Password.

- Identifiant aléatoire de 256 bits avec `crypto.randomBytes`. Redis ne garde que son empreinte SHA-256.
- Cookie `__Host-session` avec `HttpOnly`, `Secure`, `SameSite=Lax` et `Path=/`. `Lax` est nécessaire
  pour ouvrir le site depuis un e-mail en restant connectée.
- Nouvel identifiant à chaque connexion. L'ancien est supprimé de Redis à la déconnexion.
- Aucun jeton dans `localStorage` ou `sessionStorage`.
- **À VALIDER** : mère, 30 jours sans activité et 90 jours au plus ; doula, 12 heures au plus.
- Lien de connexion : usage unique, 10 minutes au plus (ASVS 6.5.5), stocké haché. Il ouvre une page
  avec un bouton, car certaines messageries visitent les liens toutes seules.
- Le jeton est placé après `#` dans l'adresse, puis envoyé dans le corps d'une requête POST. Il
  n'apparaît donc ni dans les journaux ni dans l'en-tête `Referer`.
- L'ASVS 6.6.2 demande de lier le lien à la demande d'origine. Règle à définir à l'étape du compte pour
  une mère qui demande le lien sur ordinateur et l'ouvre sur son téléphone.
- Changer d'e-mail ou supprimer le compte demande une nouvelle connexion.
- **Écart connu :** l'ASVS 6.3.3 demande, au niveau 2, plusieurs facteurs pour tout le monde. Le cahier
  des charges ne les prévoit que pour la doula. Décision et mesures de remplacement à écrire à l'étape
  du compte.

### Chiffrement
Fiches : Cryptographic Storage, Transport Layer Security, Key Management.

- TLS 1.2 au minimum, 1.3 de préférence, géré par Caddy. HTTP redirigé vers HTTPS.
- `node:crypto` seulement. Jamais d'algorithme écrit à la main, ni MD5, ni SHA-1.
- Sauvegardes chiffrées avant de quitter le serveur. La clé n'est pas gardée au même endroit.
- **À VALIDER** : chiffrer en plus les messages et les notes dans la base, selon l'avis du juriste.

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

- Aucun envoi n'est prévu en version 1.0. Tout corps de plus de 100 Ko est refusé.
- Si un envoi devient nécessaire : liste d'extensions, contenu vérifié, nom généré par le serveur,
  taille limitée.
- Le stockage se fait hors du site et **sur un autre domaine**. Notre CSP autorise les scripts venant du
  site : un fichier envoyé ne doit jamais y être servi.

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

### Limites de requêtes
Fiches : Denial of Service, Bot Management and Anti-Automation, Credential Stuffing Prevention.

- Corps : 100 Ko au plus, sinon 413. Taille non annoncée : 411. Code : `server/utils/body-limit.ts`.
- **À VALIDER** à l'étape du compte, avec des compteurs dans Redis : 5 liens par e-mail et 20 par
  adresse IP chaque heure ; 10 réservations d'appel par IP chaque heure.
- L'adresse IP vient de Caddy. Ne jamais croire un `X-Forwarded-For` envoyé par le navigateur.
- Si Redis est en panne, la connexion est refusée. Les pages publiques restent ouvertes.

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

### Secrets
Fiche : Secrets Management.

- Dans `.env`, jamais dans Git, et lus seulement par `getEnv()`. `.env.example` ne contient aucune
  vraie valeur.
- Jamais dans `runtimeConfig.public` ni dans un fichier de `app/` : tout y est visible.
- Valeurs différentes en développement, en test et en production.
- Un secret exposé est remplacé tout de suite, pas seulement effacé.

### Journaux
Fiches : Logging, Logging Vocabulary.

- Une ligne JSON par événement, avec l'heure en UTC.
- À journaliser : connexions réussies et refusées, accès refusés, limites atteintes, signatures fausses,
  suppressions de compte.
- Jamais : e-mail, nom, message, note, date de naissance, jeton, cookie, corps de requête, ou partie de
  l'adresse après `?`. Désigner une personne par son identifiant interne.
- Ne jamais écrire `console.error(error)` : un message de Prisma peut contenir la donnée refusée.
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

- Vérifier la signature avec la bibliothèque officielle de Stripe, sur le corps brut, avant de lire le
  contenu.
- Signature absente ou fausse : 401, sans explication.
- Enregistrer l'identifiant de l'événement et ses effets dans la même transaction. Un événement déjà
  connu répond 200 sans rien refaire.
- Comparer montant, devise et commande avec notre base. Les événements peuvent arriver en désordre :
  relire l'état du paiement chez Stripe.
- L'accès s'ouvre avec le webhook, jamais avec la page de retour.
- Un webhook peut dépasser 100 Ko : prévoir une limite propre à cette route si Stripe le demande.

## 3. Exigences ASVS 5.0.0 par étape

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
| V1.2.1, V1.2.2, V3.2.2 | Textes et adresses échappés | À faire |
| V1.3.1 | Nettoyage du HTML des articles, s'il y en a | À faire |
| V2.1.1, V2.2.1, V2.2.2 | Validation écrite et faite par le serveur | À faire |
| V2.4.1 | Protection contre les robots | À faire |
| V3.7.2 | Redirections vers des adresses connues seulement | À faire |

### Compte et connexion

| Exigences | Sujet | État |
| --- | --- | --- |
| V3.3.1 à V3.3.4 | Cookies | À faire |
| V3.5.1, V3.5.3 | CSRF et méthodes HTTP | À faire |
| V6.1.1, V6.3.1 | Limites contre les essais répétés | À faire |
| V6.3.2 | Aucun compte par défaut | À faire |
| V6.3.3 | Plusieurs facteurs | Écart connu, décision à prendre |
| V6.4.4 | Perte du second facteur de la doula | À faire |
| V6.5.1 à V6.5.5, V6.6.2, V6.6.3 | Liens et codes à usage unique | À faire |
| V7.1.1, V7.1.2, V7.2.1 à V7.2.4 | Création des sessions | À faire |
| V7.3.1, V7.3.2, V7.4.1 à V7.4.5 | Durée et fin des sessions | À faire |
| V7.5.1, V7.5.2 | Nouvelle connexion avant un changement sensible, liste des sessions | À faire |
| V11.4.1, V11.5.1 | Empreintes et valeurs aléatoires | À faire |
| V14.2.1, V14.3.1 à V14.3.3 | Rien de sensible dans l'adresse, le cache ou le navigateur | À faire |
| V16.3.1 à V16.3.3 | Journal des connexions et des refus | À faire |

### Programme, plans, notes et messages

| Exigences | Sujet | État |
| --- | --- | --- |
| V8.1.1, V8.1.2, V8.2.1 à V8.2.3, V8.3.1 | Droits par rôle, par donnée et par champ | À faire |
| V14.1.1, V14.1.2 | Classement des données sensibles | Commencé dans `points-juridiques.md` |
| V15.3.1, V15.3.3 | Champs renvoyés et acceptés | À faire |
| V5.4.2 | Nom des fichiers PDF exportés | À faire |

### Paiement (6)

| Exigences | Sujet | État |
| --- | --- | --- |
| V2.3.1 | Étapes dans l'ordre : payer, puis accéder | À faire |
| V2.3.3, V2.3.4 | Transactions, dernière place d'un groupe | À faire |
| V13.2.4, V13.2.5, V15.3.2 | Services extérieurs autorisés, sans redirection | À faire |
| V16.5.2, V16.5.3 | Panne de Stripe : ne rien ouvrir | À faire |

### Rendez-vous (8)

| Exigences | Sujet | État |
| --- | --- | --- |
| V2.2.3 | Cohérence des dates et du fuseau horaire | À faire |
| V2.3.2, V2.3.4 | Solde respecté, créneau pris une seule fois | Testé en base ; route à faire |

### Mise en ligne

| Exigences | Sujet | État |
| --- | --- | --- |
| V12.1.1, V12.1.2, V12.2.1, V12.2.2 | TLS et certificats | À faire |
| V4.1.2, V4.1.3, V4.2.1, V15.3.4 | Caddy : redirections, vraie adresse IP, requêtes bien délimitées | À faire |
| V11.1.1, V13.3.1, V13.3.2 | Clés et secrets | À faire |
| V13.2.2, V13.2.3 | Comptes PostgreSQL et Redis aux droits limités | À faire |
| V13.4.1, V13.4.3 à V13.4.5 | Ni `.git`, ni liste de fichiers, ni TRACE, ni page de suivi publique | À faire |
| V14.2.4 | Durées de conservation | À faire |
| V16.1.1, V16.2.1 à V16.2.4, V16.4.1 à V16.4.3 | Inventaire, format et protection des journaux | À faire |

Sans objet aujourd'hui : mots de passe (V6.2), OAuth (V10), jetons autonomes (V9), WebRTC (V17),
GraphQL (V4.3) et WebSocket (V4.4). À revoir si l'un d'eux est ajouté.

## 4. Limites connues

- La CSP n'est testée que dans Chromium, pas dans Safari ni dans Firefox.
- La vraie erreur 500 a été vérifiée à la main, le 23 décembre 2026, sur une copie avec une route
  piégée. Les tests automatiques couvrent la fonction, pas ce trajet complet.
- Une erreur qui échappe à toute requête est écrite par Nitro avec son message. À traiter avec la
  première tâche en arrière-plan.
- Vue Router écrit dans le journal la partie mal encodée d'une adresse, par exemple `%E0%A4%A`. Ne jamais
  mettre de donnée personnelle dans une adresse.
- L'adresse `/api/health` est publique. Elle dit seulement si le service répond.
