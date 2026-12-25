<script setup lang="ts">
import police from '@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2?url'

const { localeProperties } = useI18n()

useHead({
  htmlAttrs: { lang: () => localeProperties.value.language },
  link: [{ rel: 'preload', as: 'font', type: 'font/woff2', href: police, crossorigin: 'anonymous' }],
})
</script>

<template>
  <div class="facade">
    <NuxtRouteAnnouncer />
    <NuxtPage />
  </div>
</template>
