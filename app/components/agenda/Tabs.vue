<script setup lang="ts">
/** Deux agendas bien distincts : sa doula d'un côté, ses soignants de l'autre. */
defineProps<{ current: 'doula' | 'medical' }>()
const { t } = useI18n()
</script>

<template>
  <UiTabs
    :label="t('agenda.title')"
    :tabs="[{ to: '/espace/rendez-vous', label: t('agenda.tabs.doula'), current: current === 'doula' }, { to: '/espace/rendez-vous/medicaux', label: t('agenda.tabs.medical'), current: current === 'medical' }]"
  />
</template>
