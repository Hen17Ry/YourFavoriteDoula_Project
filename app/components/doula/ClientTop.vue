<script setup lang="ts">
/** Haut de la fiche d'une mère, le même sur ses quatre onglets. Son programme manque sans bloquer la page. */
const { id } = defineProps<{ id: string, name: string, current: 'overview' | 'sessions' | 'messages' | 'shared' }>()
const { t } = useI18n()
const { data } = await useFetch('/api/doula/clients/detail', { query: { id }, key: `client-${id}`, retry: 0 })
const base = `/doula/mamans/${id}`
</script>

<template>
  <NuxtLink
    class="back"
    to="/doula/mamans"
  ><span
    class="icon icon-back"
    aria-hidden="true"
  />{{ t('doula.clients.back') }}</NuxtLink>
  <div class="who">
    <span
      class="av big teinte-rose"
      aria-hidden="true"
    >{{ name.charAt(0).toUpperCase() }}</span>
    <div>
      <h1 tabindex="-1">
        {{ name }}
      </h1>
      <p v-if="data">
        {{ data.cohort ? `${data.offer}, ${data.cohort.name}` : data.offer }}
      </p>
    </div>
    <div class="actions">
      <slot />
    </div>
  </div>
  <slot name="steps" />
  <UiTabs
    :label="t('doula.clients.tabs')"
    :tabs="[
      { to: base, label: t('doula.clients.overview'), current: current === 'overview' },
      { to: `${base}?onglet=seances`, label: t('doula.clients.sessions'), current: current === 'sessions' },
      { to: `/doula/messages/${id}`, label: t('doula.messages.title'), current: current === 'messages' },
      { to: `/doula/carnet/${id}`, label: t('doula.clients.sharedTab'), count: data?.shared, current: current === 'shared' },
    ]"
  />
</template>

<style scoped>
.back { display: inline-flex; align-items: center; gap: .5rem; margin-bottom: .5rem; color: var(--gris); font-weight: 500; text-decoration: none; }
.back .icon { width: 1.125rem; height: 1.125rem; }
.who { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 1rem 1.125rem; margin-bottom: 1.625rem; }
.who > div { min-width: 0; }
.big { width: 4rem; height: 4rem; font-size: 1.375rem; }
h1 { outline: none; overflow-wrap: anywhere; }
p { color: var(--gris); }
.actions { grid-column: 1 / -1; }
.actions:not(:has(*)) { display: none; }
@media (max-width: 47.99rem) { .actions :slotted(.btn) { flex: 1 1 100%; } }
@media (min-width: 64rem) { .who { grid-template-columns: auto minmax(0, 1fr) auto; } .actions { grid-column: auto; } }
</style>
