import { defineConfig } from '@playwright/test'

// Contrôle visuel des maquettes, sur le serveur de développement :
// « pnpm dev » dans un terminal, puis « pnpm test:design » dans un autre.
export default defineConfig({
  testDir: './tests/design',
  // Un seul navigateur à la fois : la 3D se partage la carte graphique
  workers: 1,
  timeout: 180_000,
  use: {
    baseURL: process.env.DESIGN_URL ?? 'http://127.0.0.1:3000',
    locale: 'fr-FR',
    channel: 'chromium',
    launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=gl-egl'] },
  },
})
