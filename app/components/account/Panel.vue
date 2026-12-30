<script setup lang="ts">
/** Une partie de page : un titre, puis ses lignes. `status` : confirmation lue par le lecteur d'écran. */
defineProps<{ title: string, status?: string }>()
const id = useId()
</script>

<template>
  <section :aria-labelledby="id">
    <h2 :id="id">
      {{ title }}
    </h2>
    <p
      class="status"
      role="status"
    >
      {{ status }}
    </p>
    <slot />
  </section>
</template>

<style scoped>
section { min-width: 0; }
.status:not(:empty) { width: fit-content; margin-top: .5rem; padding: .375rem .75rem; background: var(--sauge); border-radius: 10px; font-weight: 500; }
</style>
