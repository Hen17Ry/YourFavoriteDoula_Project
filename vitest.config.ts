import { defineVitestProject } from '@nuxt/test-utils/config'
import { defineConfig } from 'vitest/config'

// Dossier séparé de celui de « pnpm dev ».
process.env.BUILD_DIR = '.nuxt-test'

// Préparent tous les contenus du site, mesurent une heure précise, lisent toutes les doulas de la base ou en font avancer tous les paiements : un par un, après les autres, avec le même délai.
const ALONE = ['tests/db/contents.spec.ts', 'tests/db/mailer.spec.ts', 'tests/db/pause-payments.spec.ts', 'tests/db/several-doulas.spec.ts', 'tests/db/stripe.spec.ts']

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.spec.ts'],
          environment: 'node',
        },
      },
      {
        // Vraie base PostgreSQL : TEST_DATABASE_URL, dont le nom finit par _test.
        test: {
          name: 'db',
          include: ['tests/db/**/*.spec.ts'],
          exclude: ALONE,
          environment: 'node',
          globalSetup: ['tests/db/global-setup.ts'],
          // Dix fichiers ouvrent la base en même temps : sur une machine occupée, le premier test dépasse 5 secondes.
          testTimeout: 20_000,
        },
      },
      {
        test: {
          name: 'db-seul',
          include: ALONE,
          environment: 'node',
          // Aussi quand ce groupe passe seul : sinon il partirait des restes du passage d'avant
          globalSetup: ['tests/db/global-setup.ts'],
          testTimeout: 20_000,
          maxWorkers: 1,
          sequence: { groupOrder: 1 },
        },
      },
      await defineVitestProject({
        test: {
          name: 'nuxt',
          include: ['tests/nuxt/**/*.spec.ts'],
          environment: 'nuxt',
        },
      }),
    ],
  },
})
