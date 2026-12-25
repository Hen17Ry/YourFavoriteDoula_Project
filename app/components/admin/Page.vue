<script setup lang="ts">
/** Cadre d'une page de l'administrateur. Une action sensible y redemande son code, puis repart toute seule. */
const { title } = defineProps<{ title: string, lead?: string, two?: boolean }>()
const { t } = useI18n()
useSeoMeta({ title: () => `${title} · ${t('home.title')}`, robots: 'noindex' })
const check = useTemplateRef('check')
const confirmIdentity = () => check.value!.ask()
provide(recentCheckKey, confirmIdentity)
defineExpose({ confirmIdentity })
</script>

<template>
  <SpaceShell home="/admin">
    <h1>{{ title }}</h1>
    <p
      v-if="lead"
      class="lead"
    >
      {{ lead }}
    </p>
    <slot name="before" />
    <div
      class="front"
      :class="{ two }"
    >
      <slot />
    </div>
    <AccountIdentity ref="check" />
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.lead { margin-top: .5rem; }
.front { display: grid; gap: 1.5rem; align-items: start; margin: 1.25rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .front { margin-inline: 0; padding: 2rem; gap: 2rem; } }
@media (min-width: 75rem) { .two { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2.5rem; gap: 2.5rem; } }
</style>
