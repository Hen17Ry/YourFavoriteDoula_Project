# YourFavoriteDoula

Application web qui accompagne les femmes de la fin de grossesse aux 3 mois du bébé.
La référence du projet est [docs/cahier-des-charges.md](docs/cahier-des-charges.md). Les étapes sont dans [docs/plan.md](docs/plan.md).

## Prérequis

- Node.js 24.15 ou plus récent (branche 24)
- pnpm 11
- Docker avec Docker Compose
- Ports 3000, 5433, 6380, 1025 et 8025 libres (modifiables dans `.env`)
- Pour les tests e2e seulement : ports 3100, 3180 et 3443 libres

## Installation

```bash
cp .env.example .env
# Dans .env, remplacez « remplacez_moi » aux trois endroits par le même mot de passe,
# fait de lettres et de chiffres. Pour AUTH_KEY, TOTP_KEY, MESSAGE_KEY et PUSH_KEY, quatre clés différentes :
# openssl rand -base64 32
pnpm install
pnpm exec playwright install chromium firefox webkit   # navigateurs utilisés par les tests
sudo pnpm exec playwright install-deps webkit         # paquets système de WebKit, le moteur de Safari
```

## Lancement

```bash
pnpm services:up   # PostgreSQL, Redis et Mailpit
pnpm db:migrate    # crée ou met à jour les tables
pnpm db:seed       # données de test fictives, relançable sans doublon
pnpm local         # le site sur http://127.0.0.1:3000, et les e-mails des appels
```

`pnpm local` lance deux programmes ensemble ; `Ctrl+C` arrête les deux. Séparément, dans deux terminaux :

```bash
pnpm dev           # le site seul
pnpm worker        # e-mails, rappels, paiements à vérifier et prélèvements
```

Sans `pnpm worker`, une réservation marche, mais aucun e-mail d'appel ne part. Rien n'est perdu : il envoie ce qui est encore utile à
son prochain lancement. En production, il tourne à côté du site, avec le même `.env`.

`pnpm db:seed` refuse de s'exécuter en production ou sur une base distante.

`http://127.0.0.1:3000/api/health` répond 200 si PostgreSQL et Redis fonctionnent, 503 sinon.

Pour essayer la version de production : `pnpm build`, puis `pnpm start`.

## Se connecter en local

Aucun e-mail ne sort de la machine : ils arrivent tous dans Mailpit, sur `http://127.0.0.1:8025`.

- **Mère :** ouvrez `http://127.0.0.1:3000/connexion`, écrivez `claire@example.com`, puis utilisez le
  code ou le lien reçu dans Mailpit. Le code et le lien marchent 10 minutes.
- **Doulas :** même chose avec `doula@example.com` (Awa, Paris), `maelle@example.com` (Toronto) ou `noor@example.com` (La Réunion). La première fois, scannez le QR code avec une
  application comme Google Authenticator ou Aegis, puis gardez les 10 codes de secours.
- **Administrateur :** même chose avec `admin@example.com` (Sofia, Zurich). Son espace est sur `/admin`.
- **Téléphone perdu, doula ou administrateur :** `pnpm mfa:reset doula@example.com`. La commande retire son application,
  coupe ses sessions, et la prochaine connexion redemande l'activation.

Pour passer d'un compte à l'autre, utilisez une fenêtre privée par compte.

### Inviter une doula

1. Dans `/admin`, ouvrez **Doulas**, puis **Inviter**. Écrivez un prénom et une adresse inventée, comme `lou@example.com`.
2. Ouvrez l'e-mail dans Mailpit, dans une fenêtre privée. Le lien marche une fois, pendant 48 heures.
3. Activez l'application de codes, puis choisissez fuseau, jours et lien visio de secours. Lou apparaît aussitôt sur `/reserver`.

### Créer un administrateur

```bash
pnpm admin:create adresse@exemple.fr Prénom   # la seule façon d'en créer un, aussi en production
pnpm admin:disable adresse@exemple.fr         # refusé pour le dernier administrateur actif
```

### Essayer une réservation

`pnpm db:seed` donne un agenda à chaque doula. Celui d'Awa : du lundi au vendredi, de 9 h à 12 h et de 14 h à 17 h, heure de Paris.
Réservez sur `http://127.0.0.1:3000/reserver`, puis ouvrez la confirmation dans Mailpit. Un seul appel à venir par adresse : changez
d'e-mail pour en prendre un second.

### Essayer une vente, sans argent

Aucune carte n'est demandée : la page de paiement porte « Mode test : aucun argent réel ». Avec Stripe : [docs/stripe.md](docs/stripe.md). `pnpm local` doit tourner, pour les e-mails.

1. **Mère :** réservez un appel sur `/reserver`, avec une adresse inventée.
2. **Doula :** un appel se note « fait » une fois passé. Pour ne pas attendre, rendez-le passé avec la commande ci-dessous. Dans **Appels**, ouvrez-le,
   choisissez **Fait**, puis **Proposer une offre**.
3. **Mère :** dans Mailpit, ouvrez « Ta proposition est prête », cochez les deux cases, payez. Connectez-vous ensuite avec la même adresse.
4. **Administrateur :** la vente est dans `/admin/ventes`.

```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB" -c "UPDATE discovery_calls SET starts_at = starts_at - interval '"'60 days'"', ends_at = ends_at - interval '"'60 days'"' WHERE status = '"'BOOKED'"'"'
```

Sur la page « TEST », choisissez aussi un refus, l'accord de la banque, une confirmation en retard ou perdue, ou le refus des prochains prélèvements.

### Essayer un module

1. `pnpm local`, puis `http://127.0.0.1:3000/connexion` avec l'adresse d'une mère du jeu de test (voir plus haut). Une nouvelle cliente s'obtient avec « Essayer une vente ».
2. Sur l'accueil, touchez **Commencer**. Essayez **Regarder**, **Écouter** et **Lire**, puis **Mode nuit**.
3. Ouvrez la même page dans un autre navigateur, avec la même adresse : la lecture reprend au même endroit.
4. **Doula :** `/doula/programme`, et les modules ouverts dans la page d'un groupe. **Administrateur :** `/admin/programme`, et le délai dans `/admin/reglages`.

Les textes, la vidéo et le son sont des exemples marqués « À VALIDER ». Ils n'existent que sur cette machine. Pour les refaire : `design/outils/medias-test.sh`.

### Essayer une séance, un rendez-vous et une conversation

`pnpm db:seed`, puis `pnpm local`. Deux navigateurs différents : un pour la mère, un pour la doula. Les adresses sont dans « Se connecter en local ».

1. **Séance.** Mère d'un groupe : **Rendez-vous** montre ses six séances. Doula du groupe : **Plus**, **Clientes**, le groupe, puis **Changer la date**. L'e-mail arrive dans Mailpit et la
   nouvelle date chez la mère. Pour voir **Rejoindre l'appel**, choisissez la date du jour et une heure dans moins de 10 minutes, ou lancez `pnpm essai --appel`.
2. **Rendez-vous.** Mère suivie seule : **Rendez-vous**, **Réserver un rendez-vous**, puis **Déplacer** ou **Annuler**. Doula : **Rendez-vous** le montre aussitôt.
3. **Conversation.** Mère : **Messages**, écrivez, puis **Corriger**. Doula : **Messages**, ouvrez la conversation, répondez. La page de la mère se met à jour en 20 secondes.

Ne changez pas `MESSAGE_KEY` à la main : les messages ne se liraient plus. La marche à suivre est dans [docs/securite.md](docs/securite.md), « Messages ».

### Essayer une pause et un message de la semaine

`julie@example.com` est déjà en pause. Pour les autres, le lien « Ma situation a changé » est en bas de chaque page de l'espace. Pour un message de la semaine, il faut
une date dans « Mon compte », puis le jour d'aujourd'hui et le prochain moment : 9 h, 12 h 30 ou 18 h. Les notifications demandent `PUSH_KEY`.
Le service worker ne tourne pas avec `pnpm dev` : utiliser `pnpm build` puis `pnpm start`.

### Tests à la main, sans toucher à votre base

`pnpm essai` ouvre le site et le worker sur une base à part, `yourfavouritedoula_essai`. `pnpm essai --neuf` efface cette base et la refait ; votre base habituelle
n'est jamais ouverte. Les séances, une par une, sont dans [docs/tests-manuels.md](docs/tests-manuels.md).

### Activer la double authentification sans téléphone

Une application sur ordinateur convient aussi. Avec KeePassXC :

1. Sur la page d'activation, choisissez **Copier la clé**.
2. Dans KeePassXC, ouvrez ou créez une entrée, puis faites un clic droit : **TOTP**, **Configurer le TOTP**.
3. Collez la clé, gardez les réglages par défaut (6 chiffres, 30 secondes) et validez.
4. Clic droit, **TOTP**, **Copier le TOTP**, puis collez le code sur la page.
5. Gardez les 10 codes de secours ailleurs que dans ce même fichier.

La clé ne s'affiche que pendant l'activation. Tout se fait au clavier : `Tab`, puis `Entrée`.

Ne changez pas `TOTP_KEY` ensuite : les applications déjà activées ne marcheraient plus.

## Vérifications

```bash
pnpm lint
pnpm typecheck
pnpm test        # Vitest
pnpm test:e2e    # Playwright : construit l'application
pnpm contents:prepare  # site neuf : six modules, 27 semaines et textes de départ, en brouillon ; ne touche à rien d'existant
pnpm check:publication  # contenus manquants, fictifs ou non relus : échoue tant qu'il en reste
pnpm audit:deps  # failles connues des dépendances
pnpm messages:rekey  # après un changement de MESSAGE_KEY : chiffre à nouveau les messages
pnpm calls:simulate  # combien d'anciens appels seraient effacés ; n'efface rien
```

`pnpm dev` peut rester lancé pendant toutes ces commandes : chacune écrit dans son propre dossier
(`.nuxt-check`, `.nuxt-test`, `.nuxt-build`). Seul `pnpm install` met à jour `.nuxt` : arrêtez `pnpm dev`
avant.

Les services doivent être lancés pour les deux séries de tests. `pnpm test` utilise une base séparée,
`yourfavouritedoula_test`, qu'il crée puis vide à chaque lancement. Il refuse toute base dont le nom ne
finit pas par `_test`. Même chose pour Redis : base numéro 1, jamais la 0. `pnpm test:e2e` utilise ces
mêmes bases : ne lancez pas les deux en même temps. Sans base : `pnpm test --project unit --project nuxt`.

## Contenus et publication

Tout s'écrit, se relit et se publie dans l'administration : [docs/guide-administrateur.md](docs/guide-administrateur.md). La page « Avant de publier » et
`pnpm check:publication` lisent la même liste. Tant qu'il y manque quelque chose, tout le site répond « noindex ». Rien à reconstruire après une publication.

Les fichiers envoyés vont dans `fichiers/` (`FILES_DIR`), ignoré par Git. **Ce dossier se sauvegarde avec la base :** l'un sans l'autre ne sert à rien.

## Tests e2e et Safari

`pnpm test:e2e` joue le site construit comme en production : Caddy, dans Docker, reçoit le https sur `https://localhost:3443` et le
passe à Nuxt, sur le port 3100. Playwright démarre et arrête les deux, avec un vrai `pnpm worker`. Le certificat est créé à chaque lancement et reste en mémoire :
rien n'est écrit dans le projet ni installé dans le système. Playwright l'accepte parce qu'il est réservé aux tests.

Un seul navigateur : `pnpm test:e2e --project=webkit` (ou `mobile`, `desktop`, `firefox`, `api`). WebKit, le moteur de Safari, fait
partie des vérifications de chaque étape.

**En développement, Safari ne peut pas se connecter** sur `http://127.0.0.1:3000` : il refuse les cookies `Secure` sans https. Les
pages publiques s'y affichent normalement. Pour se connecter, utilisez Chrome ou Firefox. En ligne, en https, Safari garde sa session.

## Maquettes

La page d'accueil est sur `/`. Avec `pnpm dev`, les autres maquettes sont sur `http://127.0.0.1:3000/dev/design`. Elles
n'existent pas en production. Si la page répond 404, relancez `pnpm dev`.

`pnpm test:design`, lancé à côté de `pnpm dev`, les contrôle et enregistre captures et vidéos dans
`design/captures/`. Il utilise la carte graphique.

Refaire les modèles 3D : [docs/ressources.md](docs/ressources.md).

Les règles sont dans [docs/design.md](docs/design.md) et [docs/securite.md](docs/securite.md).

## Modifier la base

1. Modifiez `prisma/schema.prisma`.
2. Lancez `pnpm exec prisma migrate dev --create-only --name nom_du_changement`.
3. Relisez le SQL créé dans `prisma/migrations/`, et ajoutez-y les contraintes que Prisma ne gère pas.
4. Lancez `pnpm db:migrate`, puis `pnpm db:generate`.

Ne modifiez jamais une migration déjà appliquée, et n'utilisez jamais `prisma db push`.

Avant une migration qui supprime une colonne, faites une sauvegarde. Le dossier `sauvegardes/` est ignoré par Git :

```bash
mkdir -p sauvegardes
docker compose exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > sauvegardes/avant.dump
docker compose exec -T postgres pg_restore -l < sauvegardes/avant.dump   # doit lister les tables
```

Avec les fichiers envoyés : `tar czf sauvegardes/fichiers.tgz fichiers`.

## Arrêt

`Ctrl+C` arrête `pnpm local`, `pnpm dev` ou `pnpm worker`.

```bash
pnpm services:down   # les données sont conservées
```

## En cas de problème

- **Les messages répondent « indisponible »** : `MESSAGE_KEY` n'est pas celle qui a chiffré la base. Remettez l'ancienne valeur : rien n'est perdu.
- **« Configuration incomplète »** : une variable manque dans `.env`. Comparez avec `.env.example`.
- **Client Prisma introuvable** : lancez `pnpm db:generate`.
- **Mot de passe PostgreSQL refusé après un changement dans `.env`** : PostgreSQL garde celui de sa
  première création. `docker compose down -v` repart de zéro, mais **efface toutes les données locales**.
