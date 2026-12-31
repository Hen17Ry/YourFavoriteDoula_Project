<script setup lang="ts">
/** La salle d'appel d'une doula. */
definePageMeta({ access: 'doula' })
const id = useRoute().params.id as string
</script>

<template>
  <CallRoom
    :id="id"
    side="doula"
  />
</template>
