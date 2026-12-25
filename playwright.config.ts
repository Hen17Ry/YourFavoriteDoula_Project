import 'dotenv/config'
import { defineConfig, devices } from '@playwright/test'
import { testServerEnv } from './tests/e2e/server'

// Port distinct de celui de « pnpm dev », pour pouvoir lancer les deux.
const port = 3100
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests/e2e',
  // Prépare la base et le Redis de test, séparés de ceux du développement.
  globalSetup: './tests/db/global-setup.ts',
  forbidOnly: !!process.env.CI,
  workers: 3,
  use: { baseURL, locale: 'fr-FR' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // Les deux autres moteurs, sur les pages publiques et la connexion. « webkit » est le moteur de Safari.
    { name: 'firefox', testMatch: /(public|login)\.spec\.ts$/, use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', testMatch: /(public|login)\.spec\.ts$/, use: { ...devices['iPhone 15'] } },
    // Sans écran : une seule fois suffit.
    { name: 'api', testMatch: /\.api\.spec\.ts$/ },
  ].map(project => ({ testIgnore: project.name === 'api' ? undefined : /\.api\.spec\.ts$/, ...project })),
  // Teste la version de production ; PostgreSQL, Redis et Mailpit doivent être lancés.
  webServer: {
    command: 'pnpm build && pnpm start',
    url: baseURL,
    env: testServerEnv(port),
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
