import { defineConfig } from '@playwright/test'

// Contrôle visuel des maquettes de l'étape 3A, sur le serveur de développement :
// « pnpm dev » dans un terminal, puis « pnpm test:design » dans un autre.
export default defineConfig({
  testDir: './tests/design',
  workers: 2,
  timeout: 60_000,
  use: {
    baseURL: process.env.DESIGN_URL ?? 'http://127.0.0.1:3000',
    locale: 'fr-FR',
  },
})
