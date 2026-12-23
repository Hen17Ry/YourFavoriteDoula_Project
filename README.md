# YourFavouriteDoula

Application web qui accompagne les femmes de la fin de grossesse aux 3 mois du bébé.
La référence du projet est [docs/cahier-des-charges.md](docs/cahier-des-charges.md).

## Prérequis

- Node.js 24.15 ou plus récent (branche 24)
- pnpm 11
- Docker avec Docker Compose
- Ports 3000, 5433 et 6380 libres (modifiables dans `.env`)

## Installation

```bash
cp .env.example .env
# Dans .env, remplacez « remplacez_moi » aux deux endroits par un mot de passe
# fait de lettres et de chiffres.
pnpm install
pnpm exec playwright install chromium   # navigateur utilisé par les tests
```

## Lancement

```bash
pnpm services:up   # PostgreSQL et Redis
pnpm dev           # http://127.0.0.1:3000
```

`http://127.0.0.1:3000/api/health` répond 200 si PostgreSQL et Redis fonctionnent, 503 sinon.

Pour essayer la version de production : `pnpm build`, puis `pnpm start`.

## Vérifications

```bash
pnpm lint
pnpm typecheck
pnpm test        # Vitest
pnpm test:e2e    # Playwright : construit l'application, services lancés obligatoires
```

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
