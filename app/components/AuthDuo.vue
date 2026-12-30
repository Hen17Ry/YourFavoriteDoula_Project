<script setup lang="ts">
/** Les deux entrées, toujours côte à côte. Personne n'y choisit un rôle. */
const { t } = useI18n()
const { path, query } = useRoute()
/** Seulement une page du site : rien d'autre de l'adresse n'entre dans la page. Le serveur la contrôle encore. */
const back = /^\/[\w-][\w/-]*$/.test(query.retour?.toString() ?? '') ? { retour: query.retour } : undefined
const CHOICES = [['/connexion', 'login'], ['/inscription', 'signup']] as const
</script>

<template>
  <nav
    class="duo"
    :aria-label="t('auth.duo.label')"
  >
    <NuxtLink
      v-for="[to, key] in CHOICES"
      :key="key"
      :to="{ path: to, query: back }"
      replace
      :aria-current="path === to ? 'page' : undefined"
    >{{ t(`auth.duo.${key}`) }}</NuxtLink>
  </nav>
</template>

<style scoped>
.duo { display: grid; grid-template-columns: 1fr 1fr; margin-top: 1.125rem; padding: .3125rem; background: var(--voile); border-radius: 15px; }
a { display: grid; place-items: center; min-height: 2.75rem; padding: .25rem .5rem; border-radius: 11px; color: var(--gris); font-weight: 500; text-align: center; text-decoration: none; }
a:hover { color: var(--encre); }
[aria-current] { background: var(--craie); color: var(--encre); font-weight: 600; box-shadow: 0 1px 3px rgb(58 46 74 / .18); }
</style>
