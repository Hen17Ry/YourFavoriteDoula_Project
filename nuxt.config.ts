import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  // Maquettes visibles seulement avec « pnpm dev » : absentes de la version de production.
  extends: process.env.NODE_ENV === 'development' ? ['./design'] : [],
  modules: ['@nuxt/eslint', '@nuxtjs/i18n'],
  devtools: { enabled: true },
  app: {
    head: {
      // Pas encore de logo : évite une requête 404 vers /favicon.ico.
      link: [{ rel: 'icon', href: 'data:,' }],
    },
  },
  css: ['~/assets/css/main.css'],
  // « pnpm dev » garde .nuxt pour lui seul. Les autres commandes choisissent le leur dans
  // package.json et vitest.config.ts : deux écritures simultanées cassent le serveur.
  buildDir: process.env.BUILD_DIR || '.nuxt',
  ignore: ['.nuxt-*/**'],
  compatibilityDate: '2025-07-15',
  vite: {
    // Même séparation pour le cache de Vite.
    cacheDir: `node_modules/.cache/vite${process.env.BUILD_DIR ?? ''}`,
    plugins: [tailwindcss()],
  },
  typescript: {
    strict: true,
    nodeTsConfig: {
      // Ajoute ces fichiers à « pnpm typecheck » (tests/nuxt l'est déjà par défaut).
      include: ['../*.config.ts', '../prisma/*.ts', '../tests/unit/**/*', '../tests/db/**/*', '../tests/e2e/**/*'],
    },
  },
  telemetry: false,
  hooks: {
    'nitro:config': (config) => {
      // Le nôtre d'abord, puis celui de Nuxt, qui affiche la page d'erreur.
      config.errorHandler = ['~~/server/error-handler', ...[config.errorHandler ?? []].flat()]
    },
  },
  eslint: {
    config: { stylistic: true },
  },
  i18n: {
    defaultLocale: 'fr',
    // Le français reste sans préfixe ; l'anglais sera servi sous /en.
    strategy: 'prefix_except_default',
    // Pour ajouter l'anglais : créer i18n/locales/en.json et une ligne ici.
    locales: [
      { code: 'fr', language: 'fr-FR', name: 'Français', file: 'fr.json' },
    ],
    detectBrowserLanguage: false,
  },
})
