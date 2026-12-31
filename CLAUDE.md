# YourFavoriteDoula

Application web qui accompagne les femmes de la fin de grossesse aux 3 mois du bébé.

## Stack

Nuxt 4 (écrans et API), TypeScript strict, Tailwind CSS 4, PostgreSQL 18 avec Prisma 7, Redis 8
(`ioredis`), Nuxt i18n, Zod, ESLint, Vitest, Playwright, pnpm. Docker Compose sert seulement à
PostgreSQL, Redis, Mailpit et LiveKit ; Nuxt tourne directement sur la machine.

### Versions fixées, à ne pas changer sans accord

- **Prisma 7.10.1** pour `prisma`, `@prisma/client` et `@prisma/adapter-pg`, toujours à la même
  version. La 8 est une réécriture complète, sortie le 22 décembre 2026, trop récente pour ce projet.
  Suivre la documentation de Prisma 7 : https://www.prisma.io/docs/orm/v7
- **TypeScript 6.0.3** : `typescript-eslint` exige une version inférieure à 6.1.0.
- **Nuxt 4** stable, pas Nuxt 5 alpha.
- **bullmq 6.7.14**, version exacte. Sa dépendance native `msgpackr-extract` reste bloquée dans `pnpm-workspace.yaml`.
- **stripe 23.4.0**, version exacte, avec l'API `2026-12-16.endive` figée dans `stripe.ts`.
- **LiveKit** : serveur 1.14.1 et enregistrement 1.16.0 (images Docker), `livekit-client` 2.26.3 et `livekit-server-sdk` 2.21.0, versions exactes.
- **ioredis 5** : `unstorage`, utilisé par Nuxt, ne prend pas en charge la 6.
- `pnpm-lock.yaml` reste dans Git, pour que toutes les machines aient les mêmes versions.

## Commandes

- `pnpm services:up` / `pnpm services:down` : démarrer / arrêter PostgreSQL, Redis, Mailpit et LiveKit
  (e-mails de test : http://127.0.0.1:8025)
- `pnpm mail:essai adresse` : un seul vrai e-mail par Resend, lancé par l'administrateur, jamais par un test (`docs/emails.md`)
- `pnpm mfa:reset adresse` : téléphone perdu, réinitialise la double authentification
- `pnpm admin:create adresse Prénom` / `pnpm admin:disable adresse` : seule façon de créer ou d'arrêter un administrateur
- `pnpm dev` : développement ; `pnpm build` puis `pnpm start` : version de production
- `pnpm essai` (`--neuf`, `--stripe`, `--appel`) : services, site et worker sur la base `…_essai`, pour les tests à la main. Jamais la base habituelle
- `pnpm video:keys` : clés de LiveKit dans `.env`, jamais affichées. `pnpm recording:up` : service d'enregistrement ; `pnpm recording:test` : un vrai enregistrement court, à part des autres tests
- `pnpm worker` : e-mails, rappels, paiements à vérifier et prélèvements, processus séparé du site ; `pnpm local` : site et worker ensemble
- `pnpm messages:rekey` : après un changement de `MESSAGE_KEY`, chiffre à nouveau les messages (`docs/securite.md`)
- `pnpm test` : `contents`, `mailer`, `pause-payments`, `several-doulas` et `stripe` passent seuls, après les autres (`ALONE` dans `vitest.config.ts`)
- `pnpm stripe:test` : notre code dans le vrai bac à sable de Stripe, avec Internet. Jamais dans les tests ordinaires (`docs/stripe.md`)
- `pnpm calls:simulate` : combien d'anciens appels seraient effacés, sans rien effacer
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` : vérifications. La suite e2e complète, **WebKit compris**, passe à
  chaque étape. Un test marqué `@lourd` passe seul, après les autres : pour un test qui demande tout le processeur, jamais un délai plus long
- `pnpm contents:prepare` : site neuf, contenus de départ en brouillon ; ne touche à rien d'existant
- `pnpm check:publication` : même liste que `/admin/publication` (`listTasks()`). Bloque la phase publique, pas le site d'essai
- `pnpm build:tools` : worker et commandes en `.mjs` pour les images. Nouvelle commande de serveur : l'ajouter à `scripts/build-tools.ts`
- `pnpm audit:deps` : failles connues des dépendances ; `pnpm test:design` : captures et contrôles des
  maquettes, avec `pnpm dev` lancé à côté
- `pnpm db:migrate` : appliquer les migrations ; `pnpm db:seed` : données de test fictives
- `pnpm db:generate` : régénérer le client Prisma après un changement de schéma

Chaque commande écrit dans son propre dossier de build (`BUILD_DIR`) : `.nuxt` appartient à `pnpm dev`.
Ne jamais lancer `nuxt build` ou `nuxt prepare` sans `BUILD_DIR` pendant que `pnpm dev` tourne.

## Organisation

- `app/` : écrans (pages, composants) ; `app/assets/css/marque.css` : couleurs, boutons et champs, seule
  source pour le site et les maquettes ; `public/logo/` : logo et favicons
  - `app/facade3d/` : récit en 3D ; `app/components/facade/` : sections de la page d'accueil
- `scripts/` : commandes ; `server/utils/publishable.ts` décide du « noindex », à chaque visite
- `server/api/` : routes API ; `server/plugins/` : démarrage ; `server/utils/` : code partagé
  - `usePrisma()`, `useRedis()` et `getEnv()` sont les seuls accès à la base, à Redis et aux variables
  - `openModule()` : seul endroit qui ouvre un module ; `server/utils/media/` : seul endroit qui connaît un service vidéo
  - `server/utils/rooms/` : appels vidéo. Seuls `livekit.ts` et `app/composables/useCall.ts` connaissent LiveKit (`docs/appels-video.md`)
  - `maySend()` décide de chaque envoi, `sendMail()` et `sendPush()` refusent sans son autorisation ; `logSecurity()` : seul journal de sécurité
- `worker/` : processus des envois. Il importe `server/utils/`, donc rien de propre à Nuxt dans les fichiers qu'il utilise
- `prisma/` : schéma, migrations et seed ; `prisma/generated/` est généré, ne pas le modifier
- `i18n/locales/` : textes de l'interface, sauf ceux de l'administration et des doulas (`i18n/pages/equipe.fr.json`, chargés par `access.global.ts` pour elles seules, clés `admin.` et `doula.`). Livrés avec le code par `i18n/i18n.config.ts`, jamais par une requête à part ; `i18n/pages/` : textes d'une seule page ou de l'éditeur ;
  `i18n/mails/fr.json` : textes des e-mails, lus par le serveur seulement. Contenus du site : dans la base ; `prisma/depart/` garde seulement les textes de départ
- `tests/unit/`, `tests/nuxt/` : Vitest ; `tests/db/` : Vitest sur une vraie base, dont le nom finit
  par `_test` ; `tests/e2e/` : Playwright, en https derrière Caddy (`https://localhost:3443`)
  - Un test de navigateur importe `test` de `tests/e2e/test.ts` : chacun y a sa propre adresse IP, vue par Caddy
  - Débordement : `getOverflow()` (`screen.ts`), jamais `innerWidth`, qui s'élargit avec le contenu sur un écran tactile simulé
- `design/` : maquettes, chargées seulement en développement sous `/dev/design`
  - `blender/` : modèles, lumière et images ; `outils/` : logo, images fixes et vidéos ;
    `references/logo/` : logo d'origine
- `docs/inventaire-ecrans.md` : chaque écran, son but, son ancienne adresse. À compléter pour tout nouvel écran. `docs/maquette-espaces.html` : référence visuelle des espaces connectés. `docs/captures-12b/` et `docs/captures-12c/` : captures finales, données fictives
- `docs/tests-manuels.md` : séances de tests à la main, avec `pnpm essai`. **À compléter à chaque étape.** `asvs.md`, `verification-v1.md`, `dossier-juriste.md`, `pret-pour-deploiement.md` : relevés de l'étape 12
- `docs/appels-video.md` : fonctionnement, ports, serveur nécessaire et pannes des appels
- `docs/` : cahier des charges, `messages/` (messages de la semaine à écrire), `sources-lieux-ecoute.md`, `plan.md` (numéro et contenu des étapes, fait foi), `stripe.md`, `securite.md`, `design.md`, `recit-facade.md`, `textes-landing.md`, `ressources.md`,
  `points-juridiques.md`, `contenus-a-fournir.md`, `guide-administrateur.md`, `guide-doula.md`, `sources-signes-alerte.md`, `comparaison-video.md` et `modules/` (à remplir par la doula). Les PDF sont d'anciens documents : ne pas
  s'en servir.

## Mise en ligne

- `deploiement/` : tout le serveur. `deploiement/yfd` est la seule commande (`yfd aide`). Guides : `docs/mise-en-ligne.md`, `serveur.md`, `suivi.md`, `sauvegardes.md`, `incident.md`, `dns.md`, `emails.md`.
- Jamais de déploiement ni de `git push` sans accord. Images construites par GitHub Actions, jamais sur cet ordinateur, sauf pour une répétition.
- Adresse `essai.…` ⇔ `SITE_STAGE=essai` : bac à sable et brouillons permis, jamais publiable. Une donnée d'essai n'entre jamais en phase publique.
- Seuls Caddy et LiveKit sont publics, sur le réseau de la machine, derrière `ufw`. Tout autre port reste sur `127.0.0.1`.
- Nouvelle table avec des données de personne : `buildExport()`, `deleteAccount()`, et penser à `replay-erasures.ts`. `revenir` et `restaurer` refont les suppressions avant de rouvrir.
- Migration destructive : `sens.sh` la reconnaît et demande `--sans-retour`. Préférer ajouter, puis retirer dans une version suivante.
- Nouvelle erreur suivie : seulement `reportError()` (`error-report.ts`), qui filtre. Nouveau total : `usage.ts`, jamais une personne.
- TURN chiffré : LiveKit ne l'annonce que sur le port 443. Ne pas remettre 5349.
- Dans un script avec `pipefail` : jamais `| grep -q`, qui peut faire échouer un contrôle réussi.
- `shellcheck` sur `deploiement/` et `scripts/serveur/` après chaque changement. Répétition : `sauvegardes/outils/repet-init.sh`, hors de Git.

## Sécurité

`docs/securite.md` est la référence et s'applique à chaque étape. Mettre à jour ses tableaux d'état.

- Ne jamais écrire « conforme OWASP » : dire ce qui est testé et ce qui ne l'est pas.
- Une route est privée par défaut. Chaque requête en base filtre sur la propriétaire de la donnée.
- Nouvelle route d'API : appeler `requireUser`, `requireRole`, `requireOwned`, `requireRecentLogin`,
  `requireSetup` ou `requireStage` dans le fichier. Une route publique s'ajoute à `server/utils/access.ts`, avec accord.
- Une route qui reçoit un identifiant s'ajoute aussi à `tests/objects.ts`, avec son attaque ou la raison de son absence.
- `/api/calls/book` répond par paliers de 300 ms : ne pas retirer cette attente. Hors de cette machine, `TRUSTED_PROXIES` est obligatoire.
- Nouvelle page : `definePageMeta({ access })`, sinon elle répond 404. Ses données passent par l'API. L'ajouter à `tests/e2e/pages.spec.ts` (320 px, zoom, textes longs).
  Une page publique appelle `usePublicPage()` et s'ajoute à `PUBLIC_PAGES` pour sortir du « noindex ».
- Changer un rôle seulement avec `changeRole()`. Les limites et durées sont dans `docs/securite.md`.
- Toute entrée passe par un schéma Zod strict. Ni `v-html` sur un contenu de la base, ni requête SQL
  « Unsafe ».
- Cookies `Secure` et `__Host-` partout, sans exception pour Safari ni pour les tests. Safari ne se connecte donc pas en http local.
- Ne pas affaiblir la CSP : pas de script en ligne sans nonce, un domaine exact par nouveau service.
- Le nonce n'est jamais ajouté à `html.body`. Une page HTML n'est ni mise en cache ni générée à l'avance.
- Ne jamais écrire `console.error(error)` : le message peut contenir une donnée personnelle.
- `pnpm audit:deps` sans alerte avant chaque commit d'étape.

## Design

`docs/design.md` est la référence et s'applique à chaque écran.

- Pastels pour les fonds et les illustrations, tons foncés de la même famille pour textes et actions.
- Contraste WCAG 2.2 AA mesuré. Zones tactiles de 44 pixels au minimum.
- Une action principale par écran. Tous les états sont dessinés.
- **Espaces connectés :** la maquette l'emporte sur les règles plus anciennes. Une seule coque, `SpaceShell.vue` ; styles dans `espaces.css`, composants dans `components/ui/`. Listes, lignes fines, espace : ni grille de cartes, ni ombre, ni capitales.
- **Mots :** « vous » dans la connexion, les espaces et les e-mails ; « tu » sur les pages publiques et dans les contenus. À l'écran : « étape », « maman ». Dans le code : `module`, `client`.
- `public/aide/` : images de « Comment ça marche », faites avec des données fictives. À refaire si un écran change.
- Deux polices au maximum, servies par le site. Icônes Phosphor, jamais d'emoji.
- Regarder les captures à 390, 768 et 1440 pixels avant de valider un écran.
- **Direction choisie : La façade.** Rose pastel de la marque, prune pour textes et boutons. La nuit reste
  lilas. Jamais de noir, de texte rose sur fond clair ni de texte clair sur le rose.
- **Nom : YourFavoriteDoula,** sans « u ». Le dossier, Docker et les bases gardent l'ancien identifiant.
- La doula répond le matin, jamais la nuit : rien ne doit laisser croire à une aide immédiate.
- Le berceau est toujours vide, sans rien dedans ni dessus (couchage sûr).
- **Navbar : « la corniche ».** Il n'y a plus d'autre version.
- Three.js, GSAP et Lenis : seulement sur le récit, par import dynamique (`useRecit3D.ts`). Pas de Draco,
  Meshopt ni KTX2 : ils demandent WebAssembly, que la CSP interdit.
- Tout modèle ou texture : source et licence dans `docs/ressources.md`.

## Contenus

- Prix et adresse de contact : dans la base (« Prix », « Réglages »), plus dans `fr.json`.
- Rien d'inventé : un contenu inconnu reste vide. Ne jamais approuver un contenu soi-même, ni écrire une relecture dans la base.
- Contenus : seulement `server/utils/contents/`. Écrire : `saveDraft()`. Envoyer : `submitContent()`. Relire : `decideReview()`. Publier : `publishContent()`. Pages publiques : `readLibrary()`, gardée en
  mémoire ; `forgetLibrary()` après tout changement visible.
- Une approbation vaut pour une version exacte. La base refuse de publier un texte de santé ou juridique sans elle : ne jamais contourner ce déclencheur. Une version et une relecture ne se modifient pas.
- Champs d'un contenu : `shared/utils/content-fields.ts`, seule liste pour l'éditeur, le contrôle et l'affichage. Blocs et liens : `shared/utils/blocks.ts` (`isSafeHref()`). Sans Zod : ils arrivent dans les pages.
- Textes laissés dans le code (`FIXED_TEXTS`) : `submitCodeTexts()` les envoie seule au relecteur, dès qu'une phrase change.
- Fichiers : `server/utils/files/`. Vrai type lu dans les octets, images recréées, noms au hasard, dossier `FILES_DIR` à sauvegarder avec la base. Jamais de SVG ni de HTML.
- Relecteur (`REVIEWER`) : textes envoyés de son domaine, rien d'autre. `readReviewer()` et `readable()`.
- Doula publique : `readDoulas()`. Accord de photo retiré ou accès arrêté : elle disparaît sans rien publier.
- `/signes-alerte` : chaque signe et chaque numéro porte sa source officielle, recopiée dans `docs/sources-signes-alerte.md`. Aucun
  JavaScript nécessaire : y aller par un `<a>` simple. Chaque nouvel écran doit garder un lien vers cette page.
- Poids : 450 Ko sur mobile avant la 3D, 3 Mo de 3D. Ne pas relever ces limites sans accord.

## Base de données

- Migrations Prisma versionnées, jamais `db push`. Ne pas modifier une migration déjà appliquée.
- Les contraintes `CHECK`, d'exclusion et l'index unique partiel des consentements sont écrits à la
  main dans la migration `init_v1` : Prisma ne les voit pas. Les garder si une table est recréée.
- Montants en centimes entiers avec la devise. Dates et heures en `timestamptz`, date prévue et date
  de naissance en `DATE`.
- Solde restant = achetés - tenus. Réservables = achetés - tenus - prévus. Toujours calculés, jamais
  stockés. Réserver seulement avec `bookAppointment()`. Une absence (`NO_SHOW`) ne coûte rien.
- `enrollments.ends_at` se calcule avec `getAccessEnd()`. Après l'expiration, la cliente garde l'accès
  à ses propres plans et notes.
- Supprimer un compte seulement avec `deleteAccount()`. Mettre à jour cette fonction, `buildExport()` et
  `docs/points-juridiques.md` si une table contient de nouvelles données personnelles.
- Dates de grossesse et accords : seulement par `server/utils/account.ts`. Pas de date sans accord. Un texte
  d'accord modifié change aussi `CONSENT_VERSIONS`.
- Ne jamais demander ni stocker la raison d'une pause de parcours.
- Un contenu de santé n'est publié que relu, langue par langue (`is_health_content`, `true` par défaut).

### Appels et agenda

- `server/utils/slots.ts` est le seul calcul des créneaux libres (appels, rendez-vous, séances de groupe).
- Appels seulement avec `bookCall()`, `moveCall()`, `cancelCall()`, `markCall()` et `markUnsuitable()`. Durée et rappels : « Réglages » et « E-mails et rappels ». Horaires en minutes locales, dans le fuseau de la doula.
- La base refuse deux événements de la doula au même moment, toutes tables comprises (`refuse_agenda_overlap`).
- `call_notices` dit quels e-mails partent et quand. Redis ne fait que réveiller le worker : ne rien y stocker qui manquerait s'il est vidé.
- Objets d'e-mail et fichier calendrier : jamais « doula », « grossesse » ni « bébé ». Seule exception : le titre d'événement « Rendez-vous YourFavoriteDoula », jamais pour un rendez-vous médical.
- « Pas adapté » : `markUnsuitable()`. La mère ne voit jamais cette étiquette, seulement le mot de sa doula. La note de la doula est dans l'export.
- **L'appel n'existe qu'après la confirmation de l'adresse.** Avant : `holdCall()` garde l'heure 15 minutes dans Redis (`holds.ts`), sans rien écrire en base. Après : `bookHeld()` ouvre le compte et réserve. Garder une heure ne lit aucun compte : même réponse pour toutes. Lien ouvert dans un autre navigateur, ou double authentification : la mère confirme à l'écran (`waiting-call.ts`), rien n'est réservé avant.
- La mère voit, déplace ou annule son appel dans `/espace/rendez-vous/appel`, connectée. Plus de lien à jeton.
- `twin` (`tellApart()`) distingue deux doulas au même prénom par leur adresse : administrateur seulement, jamais une page publique.
- Suppression automatique des anciens appels : durée relue par un juriste **et** activation séparée dans « Réglages » (`switchRetention()`).

### Compte gratuit et accueils

- Inscription : `signup.ts` seulement. Rien dans la base avant la confirmation de l'adresse, jamais un rôle. Adresse connue : même réponse et même durée ; seul l'e-mail le dit.
- `readSituation()` choisit l'accueil d'une mère : `free`, `call`, `called`, `proposal`, `care`, `ended`. Un compte gratuit n'ouvre rien de payant.
- « Pour commencer » (`readGuide()`) se coche par ce qui existe en base, jamais à la main.
- Textes des e-mails : `mail-texts.ts`. Connexion, sécurité, pause et urgences ne se changent que dans le code (`LOCKED`).
- Envoi : `sendMail()` choisit Mailpit ou Resend (`MAIL_PROVIDER`). Seul `mail-provider.ts` connaît Resend, qui garde chaque e-mail aux États-Unis : jamais un message, un mot de doula, une étape, une note ni un numéro dans un e-mail. Codes prioritaires et limite : `countMail()`.
- Le mot d'une doula se lit dans l'espace (`readWord()`), 30 jours.
- « État du service » n'affiche que ce qui est vraiment mesuré.
- Recherche d'administrateur : en POST. Un filtre va dans l'adresse avec `useFilter()`, jamais un nom ni un e-mail.

### Rôles et doulas

- Il y a plusieurs doulas. Toute donnée liée à une doula porte son `doula_id`, et toute requête de doula filtre dessus.
- Un compte, un rôle : `MOTHER`, `DOULA`, `ADMIN` ou `REVIEWER`. `requireRole(event, 'DOULA')` ne laisse pas entrer un administrateur.
- L'administrateur ne lit ni messages, ni plans, ni notes, ni dates, ni accords : son code ne nomme même pas ces tables.
- Nouvelle route : l'ajouter à `tests/rights.ts` et au tableau de `docs/securite.md`. Un test compare les deux.
- « Réservable » : seulement `BOOKABLE` et `listBookableDoulas()`. Confier ou couper : `reassignCall()`, `reassignClient()`, `disableDoula()`.
- Action d'administrateur : `recordEvent()` dans la même transaction. Nombres, états et identifiants, jamais un nom ni un e-mail.
- Un texte de doula qui part par e-mail n'accepte ni lien ni adresse (`callNoteSchema`, `firstNameSchema`).

### Ventes

- Appel découverte obligatoire avant l'achat. Le prix vient de la base, figé dans la proposition. Jamais un montant reçu du navigateur.
- `server/utils/payments/` : seul endroit qui connaît un prestataire. Le simulé et le bac à sable sont refusés hors de cette machine, une vraie clé sans `REAL_PAYMENTS=oui` aussi. Ne jamais afficher ni lire une clé.
- Notification : notée par la route, traitée par `handleEvent()` dans le worker. Tout est relu chez le prestataire, rien n'est cru.
- Prélèvement : toute recherche contient aussi `NOT_DISPUTED`. Une carte abandonnée passe par `forgetCard()`. Remboursement total : l'accès se ferme à la confirmation.
- Tests sans Internet : `tests/fake-stripe.ts`. « Mode test » (`SaleTestBand`) sur tout écran où l'on paie.
- Seul `applyPayment()` marque une échéance payée et ouvre un accès. `requestRefund()` : seule façon de rembourser. `splitAmount()` : seule répartition.
- Verrous toujours dans cet ordre : proposition, commande, groupe (`lockSale()`, `lockCohort()`). Places : `countTaken()`.
- Toute opération d'argent écrit `recordSale()` dans la même transaction. `sale_events` ne se modifie pas.
- `orders.call_doula_id` : doula de l'appel. `orders.doula_id` : doula qui accompagne. À garder pour la rémunération (10B).
- Conditions de vente et charte : leur version (`vente-3`, `charte-2`) vient du contenu publié, `readTermsVersions()`. Un texte changé pendant un paiement répond 409 `terms-changed`.
- `shared/utils/sales.ts` arrive dans les pages : pas de Zod, que la CSP bloque.

### Programme

- Toute route du programme passe par `requireModule()`, y compris un morceau de fichier. Une adresse de média n'est jamais écrite dans la page.
- `MEDIA_PROVIDER=local` est refusé hors de cette machine. Ses fichiers sont dans `media-local/`, jamais dans `public/`.
- `moduleProgress` ne se nomme que dans `program.ts`, `program-totals.ts` et `export.ts` : ni la doula, ni l'administrateur ne lisent la progression d'une mère.
- Délai d'ouverture : seulement `saveLeadDays()`, qui garde l'historique. Un module ouvert ne se referme pas.
- Texte d'un module : `parseModuleText()` et `ProgramText`. Un module non relu ne sort pas sur un vrai site (`getContentState()`).
- Relecteur et date sous un contenu de santé : `ContentReviewed.vue`, seulement après une vraie relecture. Son nom seulement avec son accord.
- Jamais de retard, de pourcentage ni de série de jours. Ne jamais promettre que la copie est impossible.
- `shared/utils/program.ts` arrive dans les pages : pas de Zod.

### Séances, rendez-vous et messages

- Un lien d'e-mail ne ramène qu'aux pages de `RETURN_PAGES` et aux actions de `RETURN_ACTIONS` (`shared/utils/paths.ts`). Nouvelle page privée : l'y ajouter.
- Lien externe : un secours, facultatif, éteint au départ (`backupLinkEnabledAt`). Seulement par `readRoomPage()`, quand la salle est ouverte. Jamais dans une autre réponse, un e-mail, un fichier calendrier ou un journal.
- Séance : `moveSession()` et `cancelSession()`. Rendez-vous : `bookAppointment()`, `moveAppointment()`, `cancelAppointment()`, `markAppointment()`.
- Rappels : la veille et deux heures avant par e-mail, dix minutes avant par notification seulement. Séances et rendez-vous : `agenda_notices`, relus au moment d'envoyer. Appels : `call_notices`.
- Doula actuelle d'une mère : `findCare()`, relu à chaque requête. Messages : seulement `server/utils/messages.ts`.
- Seul `message-crypto.ts` chiffre et ouvre un message. `openMessage` n'apparaît que dans `messages.ts` et `export.ts`. Jamais de contenu dans une erreur, un journal, un e-mail ou Redis.
- Ne pas analyser les messages. Ne jamais afficher « vu ». « Ce n'est pas un service d'urgence » reste au-dessus de chaque champ.
- Administrateur : `message-totals.ts`, un nombre et une durée.
- `shared/utils/agenda.ts` et `messages.ts` arrivent dans les pages : pas de Zod.

### Appels vidéo

- Entrer : seulement `enterRoom()`, qui relit rôle, rendez-vous, heure et accès. Un jeton : une personne, une salle, deux minutes. La mère n'en a pas tant que sa doula n'est pas là.
- La salle ouvre 10 minutes avant et ferme 30 minutes après (`shared/utils/rooms.ts`, sans Zod). `sweepRooms()` fait sortir qui n'a plus le droit.
- L'administrateur n'entre jamais. Aucune fonction n'allume un micro ou une caméra à distance.
- Après une coupure, `proveReturn()` vérifie que le son et l'image arrivent vraiment : Firefox se dit parfois reconnecté sans rien recevoir. Ne pas l'enlever.
- Finir un appel ne conclut rien. On garde présence, début, fin et incidents ; jamais la discussion écrite.
- Ne jamais écrire « chiffré de bout en bout » : c'est faux.
- Caméra et micro : autorisés par les en-têtes sur la seule page d'appel (`isRoomPath()`).
- En local, le son et l'image passent par `docker0` : Firefox refuse `127.0.0.1`. Garder `node_ip`, sinon LiveKit interroge un serveur extérieur.
- Enregistrement : `recordings.ts` seulement. Son seul, rendez-vous individuels seulement, éteint au départ. Un refus n'est écrit nulle part. Texte d'accord changé : changer `RECORDING_VERSION`.

### Pause, message de la semaine et notifications

- **Nouvel envoi :** une ligne dans `SENDS` (`may-send.ts`) et dans `tests/sends.ts`, puis le tableau de `docs/securite.md`. Jamais d'envoi sans `maySend()` juste avant.
- La pause : seulement `pauseJourney()` et `resumeJourney()`, par la mère. Jamais de raison, ni dans un journal, une statistique ou l'export comptable.
- Toute requête qui cherche un prélèvement ou une relance contient `NOT_PAUSED`. Pause de moins d'un jour, ou répétée en 30 jours : les échéances reculent de sa durée exacte, sans plus.
- Un écran de la mère lit `usePaused()`. En pause : ni bébé, ni semaine, ni module, ni image, ni rose. « Pause » ne sert jamais pour un paiement : dire « suspendu ».
- Message de la semaine : `weekly-rules.ts`. Une date prévue passée ne veut jamais dire que le bébé est né. Rien n'est rattrapé.
- Service worker (`offline-page.ts`) : il ne garde que `/numeros`. Ne jamais y ajouter une page privée.
- Relire chaque phrase en imaginant qu'elle est lue par une femme qui vient de perdre son bébé.

### Mon carnet

- Plans et rendez-vous médicaux : seulement `notebook.ts` et `visits.ts`. `sealNote()` et `openNote()` : seulement `notebook-store.ts` et la rotation. Pas d'écriture sans l'accord `NOTEBOOK`.
- La doula lit par `readSharedNotebook()`, un élément partagé à la fois. L'administration ne nomme jamais ces tables.
- Chaque réponse garde la question et la version qu'elle a vues. Une version dépassée répond 409 : ne jamais écraser.
- Questions et idées : contenus de santé `site:plan-naissance`, `site:plan-apres`, `site:rendez-vous-medicaux`. Jamais en dur.
- Rappel : `visit-reminders.ts`, texte neutre fixe. Notifications : un seul texte pour toutes.
- Feuille : jamais de PDF sur le serveur, titre de page neutre. `shared/utils/notebook.ts` et `pages.ts` arrivent dans les pages : pas de Zod.

### Limite connue

- Un seul parcours par mère : une seconde grossesse n'est pas encore gérée.

### À faire dans les étapes suivantes

- **Argent réel :** liste « Passer en réel » de `docs/stripe.md`. Faire valider `settlePendingInstallments()` et l'accès pendant une contestation.
- **Étape 13B :** mise en ligne réelle avec `docs/mise-en-ligne.md`, essais sur de vrais téléphones, copie des sauvegardes en Europe.

## Règles permanentes

- `docs/cahier-des-charges.md` est la référence. En cas de doute, demande.
- Ne fais que l'étape demandée, sans fonctionnalité en plus.
- Les droits d'accès sont toujours vérifiés côté serveur.
- Toute entrée utilisateur est validée côté serveur.
- Aucun secret dans le code ou dans Git.
- Aucune donnée personnelle ou de santé dans les logs.
- N'invente jamais de conseil médical, de numéro d'urgence ou d'avis client. Mets un texte marqué
  « À VALIDER ».
- Textes d'interface dans les fichiers de traduction, jamais en dur.
- Interface pensée d'abord pour mobile et accessible.
- Pas de microservices ni de dépendance inutile.
- Pas de `git push` ni de déploiement sans accord.
