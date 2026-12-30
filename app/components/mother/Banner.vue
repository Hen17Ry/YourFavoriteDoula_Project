<script setup lang="ts">
/** Sa prochaine étape : un titre, une phrase, un bouton plein. Le paysage n'est jamais sous le texte. */
defineProps<{ title: string, text?: string, at?: number | null }>()
</script>

<template>
  <section
    class="day"
    aria-labelledby="etape"
  >
    <div class="words">
      <h2 id="etape">
        {{ title }}
      </h2>
      <p v-if="text">
        {{ text }}
      </p>
      <slot />
    </div>
    <MotherPath
      class="view"
      :at="at"
    />
  </section>
</template>

<style scoped>
.day { position: relative; display: grid; overflow: hidden; background: var(--rose-peche); border-radius: 24px; }
.words { position: relative; z-index: 1; display: grid; justify-items: start; align-content: center; gap: .875rem; padding: 1.625rem 1.375rem .375rem; }
h2 { font-size: 1.5625rem; line-height: 1.15; letter-spacing: -.02em; text-wrap: balance; }
.view { width: 100%; height: 12.5rem; }
.words :deep(.actions) { width: 100%; margin-top: .25rem; }
@media (max-width: 47.99rem) { .words :deep(.btn) { width: 100%; } }
@media (min-width: 48rem) {
  .day { grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); min-height: 20.625rem; border-radius: 28px; }
  .words { padding: 2.5rem 0 3.5rem 2.5rem; }
  h2 { font-size: 1.875rem; }
  .view { position: absolute; right: 0; bottom: 0; height: 100%; }
}
/* Entre les deux, le texte passe au-dessus du dessin au lieu de le toucher */
@media (min-width: 48rem) and (max-width: 83.99rem) {
  .day { grid-template-columns: minmax(0, 1fr); min-height: 0; }
  .words { padding: 2rem 2rem 0; }
  .view { position: static; height: 15rem; }
}
</style>
