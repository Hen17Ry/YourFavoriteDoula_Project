<script setup lang="ts">
const { localeProperties } = useI18n()

useHead({
  htmlAttrs: { lang: () => localeProperties.value.language },
})
</script>

<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtPage />
  </div>
</template>
