<script setup lang="ts">
/** Une cliente en pause : ce que sa doula sait, et une courte aide. Jamais de raison. */
defineProps<{ pause: { contact: boolean } }>()
const { t } = useI18n()
const { data } = useFetch('/api/doula/texts', { key: 'doula-texts' })
</script>

<template>
  <section>
    <h2>{{ t('doula.clients.pausedTitle') }}</h2>
    <p><strong>{{ t(pause.contact ? 'doula.clients.contactYes' : 'doula.clients.contactNo') }}</strong></p>
    <p v-if="pause.contact && data?.pauseHelp">
      {{ data.pauseHelp }}
    </p>
  </section>
</template>

<style scoped>
section { display: grid; gap: .5rem; max-width: 52rem; margin-bottom: 1.5rem; padding: 1.125rem 1.375rem; background: var(--voile); border-radius: 18px; }
strong { font-weight: 600; }
</style>
