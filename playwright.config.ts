import 'dotenv/config'
import { defineConfig, devices } from '@playwright/test'
import { BASE, NUXT_PORT, testServerEnv } from './tests/e2e/server'

// Caddy en HTTPS devant Nuxt, comme en production : Safari refuse les cookies de connexion en HTTP.
// Ports distincts de celui de « pnpm dev », pour pouvoir lancer les deux.

/** Caméra et micro simulés par le navigateur : une mire qui tourne et un bip. Aucun vrai appareil n'est ouvert. */
const FAKE_MEDIA = { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }
const FAKE_FIREFOX = { 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true, 'media.peerconnection.ice.loopback': true, 'media.peerconnection.ice.proxy_only_if_behind_proxy': false, 'media.peerconnection.ice.obfuscate_host_addresses': false }

export default defineConfig({
  testDir: './tests/e2e',
  // Prépare la base et le Redis de test, séparés de ceux du développement.
  globalSetup: './tests/db/global-setup.ts',
  forbidOnly: !!process.env.CI,
  workers: 3,
  // Le service worker a son propre test (weekly.spec.ts). Ailleurs, il cacherait à Playwright les réponses que les tests simulent.
  // Le certificat ne sert qu'à cette adresse de test. Il n'est installé nulle part.
  use: { baseURL: BASE, ignoreHTTPSErrors: true, locale: 'fr-FR', serviceWorkers: 'block' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, launchOptions: FAKE_MEDIA } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, launchOptions: FAKE_MEDIA } },
    // Les deux autres moteurs, sur les pages publiques, la connexion, les nouveaux espaces, la réservation, l'administration, l'invitation, la vente, le programme, les rendez-vous, les messages, la pause, le message de la semaine, les contenus et le carnet. « webkit » est le moteur de Safari.
    { name: 'firefox', testMatch: /(public|login|spaces|booking|admin|invitation|sales|program|agenda|messages|pause|weekly|contents|notebook|room|reminders)\.spec\.ts$/, use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 }, launchOptions: { firefoxUserPrefs: FAKE_FIREFOX } } },
    { name: 'webkit', testMatch: /(public|login|spaces|booking|admin|invitation|sales|program|agenda|messages|pause|weekly|contents|notebook|room|reminders)\.spec\.ts$/, use: { ...devices['iPhone 15'] } },
    // Sans écran : une seule fois suffit.
    { name: 'api', testMatch: /\.api\.spec\.ts$/ },
  ].map(project => ({ testIgnore: project.name === 'api' ? undefined : /\.api\.spec\.ts$/, ...project })),
  // Teste la version de production ; PostgreSQL, Redis et Mailpit doivent être lancés.
  webServer: [
    {
      command: 'pnpm build && pnpm start',
      url: `http://127.0.0.1:${NUXT_PORT}`,
      env: testServerEnv(NUXT_PORT, BASE),
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      // Le vrai processus des e-mails, comme en production
      command: 'pnpm worker',
      wait: { stdout: /prêt/ },
      env: testServerEnv(NUXT_PORT, BASE),
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      timeout: 60_000,
    },
    {
      command: `docker compose --profile e2e --profile recording-e2e up --force-recreate --no-log-prefix caddy-e2e livekit-e2e${process.env.TEST_RECORDING_DIR ? ' redis-video-e2e egress-e2e' : ''}`,
      url: BASE,
      ignoreHTTPSErrors: true,
      reuseExistingServer: false,
      // Laisse à Docker le temps d'arrêter le conteneur
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
      timeout: 180_000,
    },
  ],
})
