<script setup lang="ts">
/** Accueil d'un espace : un bonjour, puis ce qui compte aujourd'hui. */
defineProps<{ home: '/espace' | '/doula' | '/admin' | '/relecture', title: string, text?: string }>()
</script>

<template>
  <SpaceShell :home="home">
    <div class="sill">
      <div>
        <h1>{{ title }}</h1>
        <p v-if="text">
          {{ text }}
        </p>
        <slot />
      </div>
    </div>
  </SpaceShell>
</template>

<style scoped>
/* Une fenêtre éclairée, posée sur son appui */
.sill { max-width: 60rem; padding: 12px 12px 0; background: var(--rose-clair); border-bottom: 12px solid var(--rose); }
.sill > div { padding: 2rem 1.25rem 2.25rem; background: linear-gradient(var(--aube), var(--craie) 60%); }
h1 { font-size: 2rem; }
h1 + p { margin-top: .75rem; }
@media (min-width: 48rem) {
  .sill > div { padding: 3.5rem 3rem; }
  h1 { font-size: 2.75rem; }
}
</style>
