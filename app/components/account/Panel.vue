<script setup lang="ts">
/** Une fenêtre de la façade, posée sur son appui. `status` : confirmation lue par le lecteur d'écran. */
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
section { padding: 1.5rem 1.25rem .5rem; background: linear-gradient(var(--aube), var(--craie) 9rem); border-bottom: 12px solid var(--rose); }
h2 { font-size: 1.5rem; }
.status:not(:empty) { width: fit-content; margin-top: .75rem; padding: .25rem .625rem; background: var(--sauge); font-weight: 600; }
@media (min-width: 48rem) { section { padding: 2rem 2rem 1rem; } h2 { font-size: 1.75rem; } }
</style>
