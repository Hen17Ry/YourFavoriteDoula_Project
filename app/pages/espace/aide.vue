<script setup lang="ts">
import text from '~~/i18n/pages/aide.fr.json'

definePageMeta({ access: 'mother' })
// En pause : ni programme, ni image
if (usePaused().value) await navigateTo('/espace', { replace: true })
</script>

<template>
  <UiHelp
    home="/espace"
    :items="text.mother"
  >
    <p class="notice">
      {{ text.urgent }} <a
        class="lien"
        href="/signes-alerte"
      >{{ $t('space.urgent') }}</a>
    </p>
  </UiHelp>
</template>

<style scoped>
.notice { margin-top: 1rem; }
</style>
