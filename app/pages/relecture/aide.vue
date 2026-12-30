<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

definePageMeta({ access: 'reviewer' })
</script>

<template>
  <UiHelp
    home="/relecture"
    :items="text.review.help"
  />
</template>
