import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: ['prisma/generated/**', '.nuxt-*/**'],
}, {
  // Le nom d'une page est son adresse, comme dans app/pages.
  files: ['design/app/pages/**/*.vue'],
  rules: { 'vue/multi-word-component-names': 'off' },
})
