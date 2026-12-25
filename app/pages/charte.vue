<script setup lang="ts">
import text from '~~/i18n/pages/charte.fr.json'

definePageMeta({ access: 'public' })
</script>

<template>
  <LegalPage
    :text="text"
    review="charter"
  />
</template>
