import { defineVitestProject } from '@nuxt/test-utils/config'
import { defineConfig } from 'vitest/config'

// Dossier séparé de celui de « pnpm dev ».
process.env.BUILD_DIR = '.nuxt-test'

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
          environment: 'node',
          globalSetup: ['tests/db/global-setup.ts'],
          // Dix fichiers ouvrent la base en même temps : sur une machine occupée, le premier test dépasse 5 secondes.
          testTimeout: 20_000,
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
