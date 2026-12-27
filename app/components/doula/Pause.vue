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
section { display: grid; gap: .5rem; max-width: 52rem; margin: 1.25rem 0 0; padding: 1rem 1.25rem; background: var(--brume); }
h2 { font-size: 1.25rem; }
strong { font-weight: 600; }
</style>
