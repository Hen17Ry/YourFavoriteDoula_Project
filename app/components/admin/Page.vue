<script setup lang="ts">
/** Cadre d'une page de l'administrateur. Une action sensible y redemande son code, puis repart toute seule. */
const { title } = defineProps<{ title: string, lead?: string | null, two?: boolean, back?: { to: string, label: string } }>()
const { t } = useI18n()
useSeoMeta({ title: () => `${title} · ${t('home.title')}`, robots: 'noindex' })
const check = useTemplateRef('check')
const confirmIdentity = () => check.value!.ask()
provide(recentCheckKey, confirmIdentity)
defineExpose({ confirmIdentity })
</script>

<template>
  <SpaceShell home="/admin">
    <UiTop
      :title="title"
      :text="lead"
      :back="back"
    >
      <template
        v-if="$slots.action"
        #action
      >
        <slot name="action" />
      </template>
    </UiTop>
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
.front { display: grid; gap: 2.5rem; align-items: start; }
.front > :slotted(*) { min-width: 0; }
@media (min-width: 75rem) { .two { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 4rem; } }
</style>
