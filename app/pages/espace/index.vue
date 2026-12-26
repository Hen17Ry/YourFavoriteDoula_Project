<script setup lang="ts">
definePageMeta({ access: 'mother' })
const { t } = useI18n()
const paused = usePaused()
useSeoMeta({ title: () => `${t(paused.value ? 'space.home' : 'mother.title')} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <SpaceShell
    home="/espace"
    :night="!paused"
  >
    <LazyPauseHome v-if="paused" />
    <LazyMotherHome v-else />
  </SpaceShell>
</template>
