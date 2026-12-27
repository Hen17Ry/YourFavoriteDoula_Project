<script setup lang="ts">
const { t } = useI18n()
</script>

<!-- Partout où l'on paie, tant que l'argent n'est pas réel. -->
<template>
  <p class="band">
    {{ t('sale.test') }}
  </p>
</template>

<style scoped>
.band { width: fit-content; max-width: 100%; margin-block: 0 1rem; padding: .25rem .75rem; background: var(--beurre); border: 2px solid var(--action); font-weight: 700; }
</style>
