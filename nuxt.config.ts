import tailwindcss from '@tailwindcss/vite'
import { getCodeIssues } from './scripts/publication'

export default defineNuxtConfig({
  // Maquettes visibles seulement avec « pnpm dev » : absentes de la version de production.
  extends: process.env.NODE_ENV === 'development' ? ['./design'] : [],
  modules: ['@nuxt/eslint', '@nuxtjs/i18n'],
  devtools: { enabled: true },
  app: {
    head: {
      link: [
        { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/logo/favicon-16.png' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/logo/favicon-32.png' },
        { rel: 'apple-touch-icon', href: '/logo/icone-180.png' },
        { rel: 'manifest', href: '/app.webmanifest' },
      ],
    },
  },
  css: ['@fontsource-variable/familjen-grotesk', '~/assets/css/main.css'],
  // « pnpm dev » garde .nuxt pour lui seul. Les autres commandes choisissent le leur dans
  // package.json et vitest.config.ts : deux écritures simultanées cassent le serveur.
  buildDir: process.env.BUILD_DIR || '.nuxt',
  ignore: ['.nuxt-*/**'],
  routeRules: {
    '/signes-alerte': { noScripts: true },
    // Anciennes adresses : des e-mails déjà partis et des favoris y mènent encore
    '/espace/carnet/rendez-vous/**': { redirect: '/espace/rendez-vous/medicaux/**' },
    '/doula/appels': { redirect: '/doula/agenda/appels' },
    '/doula/rendez-vous': { redirect: '/doula/agenda' },
    '/doula/disponibilites': { redirect: '/doula/agenda/horaires' },
    '/doula/clientes/**': { redirect: '/doula/mamans/**' },
    '/admin/relecteurs': { redirect: '/admin/doulas/relecteurs' },
  },
  // Lisible même avec une connexion très lente : aucun JavaScript, sauf quelques lignes écrites dans la page.
  // speculationRules : sinon Nuxt écrit la liste de toutes les adresses dans la page, et ouvre d'avance les liens survolés.
  experimental: { speculationRules: false },
  compatibilityDate: '2025-07-15',
  nitro: {
    // Une copie compressée de chaque fichier est préparée au build et servie à la place de l'original.
    compressPublicAssets: { gzip: true, brotli: true },
    replace: { __CODE_ISSUES__: JSON.stringify(getCodeIssues()) },
  },
  vite: {
    // Même séparation pour le cache de Vite.
    cacheDir: `node_modules/.cache/vite${process.env.BUILD_DIR ?? ''}`,
    plugins: [tailwindcss()],
  },
  typescript: {
    strict: true,
    nodeTsConfig: {
      // Ajoute ces fichiers à « pnpm typecheck » (tests/nuxt l'est déjà par défaut).
      include: ['../*.config.ts', '../prisma/*.ts', '../scripts/*.ts', '../worker/*.ts', '../tests/unit/**/*', '../tests/db/**/*', '../tests/e2e/**/*'],
    },
  },
  telemetry: false,
  hooks: {
    'build:manifest': (manifest) => {
      // Nuxt annonce chaque import dynamique au navigateur, qui le télécharge d'avance. La 3D ne doit partir
      // que si l'appareil l'affiche : voir useRecit3D.ts.
      for (const file of Object.values(manifest)) {
        file.dynamicImports = file.dynamicImports?.filter(name => !name.includes('facade3d'))
        // Même raison pour un composant « Lazy » : le navigateur le demande quand la page l'affiche.
        file.dynamicImports = file.dynamicImports?.filter(name => !name.includes('components/'))
        // Les textes de l'administration et des doulas : jamais dans le téléphone d'une mère. Voir access.global.ts.
        file.dynamicImports = file.dynamicImports?.filter(name => !name.includes('equipe.fr.json'))
        // Les textes sont toujours nécessaires : annoncés avec les scripts de la page, au lieu d'un « prefetch »,
        // que la CSP refuse dans Firefox.
        const textes = file.dynamicImports?.filter(name => name.includes('i18n.config')) ?? []
        file.dynamicImports = file.dynamicImports?.filter(name => !textes.includes(name))
        if (textes.length) file.imports = [...file.imports ?? [], ...textes]
      }
    },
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
    // Pour ajouter l'anglais : créer i18n/locales/en.json, l'ajouter à i18n/i18n.config.ts et une ligne ici.
    locales: [
      { code: 'fr', language: 'fr-FR', name: 'Français' },
    ],
    detectBrowserLanguage: false,
  },
})
