# YourFavoriteDoula

Application web qui accompagne les femmes de la fin de grossesse aux 3 mois du bébé.
La référence du projet est [docs/cahier-des-charges.md](docs/cahier-des-charges.md).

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
# fait de lettres et de chiffres. Pour AUTH_KEY et TOTP_KEY, deux clés différentes :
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
pnpm dev           # http://127.0.0.1:3000
```

`pnpm db:seed` refuse de s'exécuter en production ou sur une base distante.

`http://127.0.0.1:3000/api/health` répond 200 si PostgreSQL et Redis fonctionnent, 503 sinon.

Pour essayer la version de production : `pnpm build`, puis `pnpm start`.

## Se connecter en local

Aucun e-mail ne sort de la machine : ils arrivent tous dans Mailpit, sur `http://127.0.0.1:8025`.

- **Mère :** ouvrez `http://127.0.0.1:3000/connexion`, écrivez `claire@example.com`, puis utilisez le
  code ou le lien reçu dans Mailpit. Le code et le lien marchent 10 minutes.
- **Doula :** même chose avec `doula@example.com`. La première fois, scannez le QR code avec une
  application comme Google Authenticator ou Aegis, puis gardez les 10 codes de secours.
- **Téléphone de la doula perdu :** `pnpm mfa:reset doula@example.com`. La commande retire son application,
  coupe ses sessions, et la prochaine connexion redemande l'activation.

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
pnpm check:publication  # contenus manquants, fictifs ou non relus : échoue tant qu'il en reste
pnpm audit:deps  # failles connues des dépendances
```

`pnpm dev` peut rester lancé pendant toutes ces commandes : chacune écrit dans son propre dossier
(`.nuxt-check`, `.nuxt-test`, `.nuxt-build`). Seul `pnpm install` met à jour `.nuxt` : arrêtez `pnpm dev`
avant.

Les services doivent être lancés pour les deux séries de tests. `pnpm test` utilise une base séparée,
`yourfavouritedoula_test`, qu'il crée puis vide à chaque lancement. Il refuse toute base dont le nom ne
finit pas par `_test`. Même chose pour Redis : base numéro 1, jamais la 0. `pnpm test:e2e` utilise ces
mêmes bases : ne lancez pas les deux en même temps. Sans base : `pnpm test --project unit --project nuxt`.

## Contenus et publication

La liste de ce qui manque, avec le format attendu : [docs/contenus-a-fournir.md](docs/contenus-a-fournir.md). En développement, ces
contenus sont signalés en jaune. Tant que `pnpm check:publication` échoue, tout le site répond « noindex ». Après un changement,
relancez `pnpm build`.

## Tests e2e et Safari

`pnpm test:e2e` joue le site construit comme en production : Caddy, dans Docker, reçoit le https sur `https://localhost:3443` et le
passe à Nuxt, sur le port 3100. Playwright démarre et arrête les deux. Le certificat est créé à chaque lancement et reste en mémoire :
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

## Arrêt

`Ctrl+C` arrête Nuxt.

```bash
pnpm services:down   # les données sont conservées
```

## En cas de problème

- **« Configuration incomplète »** : une variable manque dans `.env`. Comparez avec `.env.example`.
- **Client Prisma introuvable** : lancez `pnpm db:generate`.
- **Mot de passe PostgreSQL refusé après un changement dans `.env`** : PostgreSQL garde celui de sa
  première création. `docker compose down -v` repart de zéro, mais **efface toutes les données locales**.
