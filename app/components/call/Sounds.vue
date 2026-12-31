<script setup lang="ts">
import type { Guest } from '~/composables/useCall'

/** Le son des autres. Un élément par personne, posé et retiré avec sa piste : jamais lié à une image. */
defineProps<{ people: Guest[] }>()
</script>

<template>
  <div hidden>
    <CallSound
      v-for="person in people.filter(({ sound }) => sound)"
      :key="person.identity"
      :track="person.sound!"
    />
  </div>
</template>
