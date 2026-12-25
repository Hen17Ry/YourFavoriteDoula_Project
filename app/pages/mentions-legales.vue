<script setup lang="ts">
import text from '~~/i18n/pages/mentions-legales.fr.json'

definePageMeta({ access: 'public' })
</script>

<template>
  <LegalPage
    :text="text"
    review="legalNotice"
  />
</template>
