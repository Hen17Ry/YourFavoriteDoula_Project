<script setup lang="ts">
// Toute adresse inconnue : évite aussi que Vue Router l'écrive en entier dans les journaux.
throw createError({ status: 404, statusText: 'Not Found', fatal: true })
</script>

<template>
  <div />
</template>
