# YourFavouriteDoula

Application web qui accompagne les femmes de la fin de grossesse aux 3 mois du bébé.

## Stack

Nuxt 4 (écrans et API), TypeScript strict, Tailwind CSS 4, PostgreSQL 18 avec Prisma 7, Redis 8
(`ioredis`), Nuxt i18n, Zod, ESLint, Vitest, Playwright, pnpm. Docker Compose sert seulement à
PostgreSQL et Redis ; Nuxt tourne directement sur la machine.

### Versions fixées, à ne pas changer sans accord

- **Prisma 7.10.1** pour `prisma`, `@prisma/client` et `@prisma/adapter-pg`, toujours à la même
  version. La 8 est une réécriture complète, sortie le 22 décembre 2026, trop récente pour ce projet.
  Suivre la documentation de Prisma 7 : https://www.prisma.io/docs/orm/v7
- **TypeScript 6.0.3** : `typescript-eslint` exige une version inférieure à 6.1.0.
- **Nuxt 4** stable, pas Nuxt 5 alpha.
- **ioredis 5** : `unstorage`, utilisé par Nuxt, ne prend pas en charge la 6.
- `pnpm-lock.yaml` reste dans Git, pour que toutes les machines aient les mêmes versions.

## Commandes

- `pnpm services:up` / `pnpm services:down` : démarrer / arrêter PostgreSQL et Redis
- `pnpm dev` : développement ; `pnpm build` puis `pnpm start` : version de production
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` : vérifications
- `pnpm db:generate` : régénérer le client Prisma après un changement de schéma

## Organisation

- `app/` : écrans (pages, styles)
- `server/api/` : routes API ; `server/plugins/` : démarrage ; `server/utils/` : code partagé
  - `usePrisma()`, `useRedis()` et `getEnv()` sont les seuls accès à la base, à Redis et aux variables
- `prisma/` : schéma ; `prisma/generated/` est généré, ne pas le modifier
- `i18n/locales/` : textes de l'interface
- `tests/unit/`, `tests/nuxt/` : Vitest ; `tests/e2e/` : Playwright
- `docs/` : cahier des charges. Les PDF sont d'anciens documents : ne pas s'en servir.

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
