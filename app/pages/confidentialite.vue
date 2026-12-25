<script setup lang="ts">
import text from '~~/i18n/pages/confidentialite.fr.json'

definePageMeta({ access: 'public' })
</script>

<template>
  <LegalPage
    :text="text"
    review="privacy"
  />
</template>
