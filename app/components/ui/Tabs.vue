<script setup lang="ts">
/** Onglets : de vrais liens, gardés dans l'adresse. « Retour » marche, et l'onglet s'ouvre sans JavaScript. */
defineProps<{ label: string, tabs: { to: string | { path?: string, query: Record<string, string | undefined> }, label: string, count?: number, current?: boolean }[] }>()
</script>

<template>
  <nav
    class="tabs"
    :aria-label="label"
  >
    <NuxtLink
      v-for="tab in tabs"
      :key="tab.label"
      :to="tab.to"
      :class="{ on: tab.current }"
      :aria-current="tab.current ? 'page' : undefined"
    >{{ tab.label }}<em v-if="tab.count">{{ tab.count }}</em></NuxtLink>
  </nav>
</template>

<style scoped>
.tabs { display: flex; gap: 1.375rem; margin-bottom: 1.5rem; overflow-x: auto; border-bottom: 1px solid var(--trait); scrollbar-width: none; }
.tabs a { display: inline-flex; align-items: center; gap: .375rem; min-height: 2.75rem; color: var(--gris); font-weight: 500; white-space: nowrap; text-decoration: none; outline-offset: -3px !important; }
.tabs a:hover { color: var(--encre); }
.tabs .on { color: var(--encre); font-weight: 600; box-shadow: inset 0 -3px var(--rose); }
em { padding: 0 .4375rem; border-radius: 9px; background: var(--trait); font-style: normal; font-size: .8125rem; font-weight: 600; color: var(--encre); }
@media (max-width: 23.99rem) { .tabs { gap: 1rem; } .tabs a { font-size: .9375rem; } }
</style>
