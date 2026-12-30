<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('space.steps')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/program')
const program = useKept(data, error)
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop
      :title="t('space.steps')"
      :text="t('program.doulaLead')"
    />
    <ProgramSteps
      class="narrow"
      :modules="program.modules"
      :zone="program.zone"
      base="/doula/programme"
    />
  </SpaceShell>
</template>
