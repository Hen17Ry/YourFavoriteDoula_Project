<script setup lang="ts">
import text from '~~/i18n/pages/conditions-de-vente.fr.json'

definePageMeta({ access: 'public' })
</script>

<template>
  <LegalPage
    :text="text"
    review="terms"
  />
</template>
