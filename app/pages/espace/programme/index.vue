<script setup lang="ts">
import { formatDate } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('program.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/program')
const program = useKept(data, error)
const lead = computed(() => {
  const { state, isSolo, endsAt, zone } = program.value
  if (state === 'suspended' || state === 'ended') return t(`program.now.${state}`, { day: endsAt ? formatDate(Date.parse(endsAt), zone) : '' })
  if (state === 'paused') return t('program.locked.paused')
  return state === 'none' ? t('program.now.none') : isSolo ? t('program.solo') : t('program.all')
})
</script>

<template>
  <SpaceShell
    home="/espace"
    night
  >
    <div class="top">
      <h1>{{ t('program.title') }}</h1>
      <ProgramLightSwitch />
    </div>
    <p class="lead">
      {{ lead }}
    </p>
    <NuxtLink
      v-if="program.state === 'none' || program.state === 'suspended'"
      class="btn"
      :to="program.state === 'none' ? '/reserver' : '/espace/achats'"
    >{{ t(program.state === 'none' ? 'program.now.call' : 'mother.see') }}</NuxtLink>
    <ProgramBuilding
      v-if="program.modules.length"
      class="rooms"
      :modules="program.modules"
      :zone="program.zone"
      base="/espace/programme"
    />
  </SpaceShell>
</template>

<style scoped>
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; }
h1 { font-size: 2rem; }
.lead { margin-top: .5rem; font-size: 1.125rem; }
.btn { margin-top: 1.25rem; }
.rooms { max-width: 60rem; margin: 1.25rem -1.25rem 0; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .rooms { margin-inline: 0; } }
</style>
