<script setup lang="ts">
/** Son temps au même endroit : ce qui vient, ses appels découverte, ses horaires. */
defineProps<{ current: 'agenda' | 'calls' | 'hours', text?: string }>()
const { t } = useI18n()
</script>

<template>
  <UiTop
    :title="t('space.schedule')"
    :text="text"
  />
  <UiTabs
    :label="t('space.schedule')"
    :tabs="[
      { to: '/doula/agenda', label: t('doula.agenda.title'), current: current === 'agenda' },
      { to: '/doula/agenda/appels', label: t('doula.calls.title'), current: current === 'calls' },
      { to: '/doula/agenda/horaires', label: t('doula.hours.title'), current: current === 'hours' },
    ]"
  />
</template>
