<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.clients.cohorts')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/doula/clients')
const list = useKept(data, error)
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop :title="t('doula.clients.cohorts')" />
    <UiEmpty
      v-if="!list.cohorts.length"
      icon="cohorts"
      :title="t('doula.clients.noCohort')"
      :text="t('doula.clients.noCohortText')"
    />
    <div class="rows groups">
      <UiRow
        v-for="cohort in list.cohorts"
        :key="cohort.id"
        :title="cohort.name"
        :text="[t('doula.clients.enrolled', { n: cohort.enrolled, max: cohort.capacity }), cohort.next && t('doula.clients.nextSession', { when: formatMoment(Date.parse(cohort.next), list.timezone) })].filter(Boolean).join('. ')"
        icon="cohorts"
        :to="`/doula/groupes/${cohort.id}`"
      />
    </div>
  </SpaceShell>
</template>

<style scoped>
.groups { max-width: 52rem; }
</style>
