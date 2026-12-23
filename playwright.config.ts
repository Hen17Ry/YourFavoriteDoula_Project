import { defineConfig, devices } from '@playwright/test'

// Port distinct de celui de « pnpm dev », pour pouvoir lancer les deux.
const port = 3100
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL, locale: 'fr-FR' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  // Teste la version de production ; PostgreSQL et Redis doivent être lancés.
  webServer: {
    command: 'pnpm build && pnpm start',
    url: baseURL,
    env: { HOST: '127.0.0.1', PORT: String(port) },
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
