<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('program.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/program')
const program = useKept(data, error)
</script>

<template>
  <SpaceShell home="/doula">
    <h1>{{ t('program.title') }}</h1>
    <p class="lead">
      {{ t('program.doulaLead') }}
    </p>
    <ProgramBuilding
      class="rooms"
      :modules="program.modules"
      :zone="program.zone"
      base="/doula/programme"
    />
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.lead { margin: .5rem 0 1.25rem; }
.rooms { max-width: 46rem; margin-inline: -1.25rem; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .rooms { margin-inline: 0; } }
</style>
