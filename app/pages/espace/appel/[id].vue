<script setup lang="ts">
/** La salle d'appel d'une mère. */
definePageMeta({ access: 'mother' })
const id = useRoute().params.id as string
</script>

<template>
  <CallRoom
    :id="id"
    side="mother"
  />
</template>
