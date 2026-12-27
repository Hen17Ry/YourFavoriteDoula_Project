<script setup lang="ts">
/** Absente de la page tant qu'il n'existe aucun avis réel, publié avec l'accord écrit de son autrice. */
const landing = useLanding()
const { t } = useI18n()
</script>

<template>
  <section
    v-if="landing?.testimonials.length"
    class="avis"
  >
    <h2>{{ t('landing.avis.title') }}</h2>
    <figure
      v-for="a in landing.testimonials"
      :key="a.id"
    >
      <blockquote>{{ a.text }}</blockquote>
      <figcaption>{{ a.author }}</figcaption>
    </figure>
  </section>
</template>

<style scoped>
.avis { position: relative; z-index: 3; padding: 5rem 1.25rem; background: var(--craie); }
h2 { font-size: clamp(2.125rem, 1.4rem + 2.8vw, 3.5rem); }
figure { margin: 2rem 0 0; max-width: 40rem; padding-left: 1.25rem; border-left: 6px solid var(--rose-clair); }
blockquote { margin: 0; font-size: 1.5rem; font-weight: 500; line-height: 1.35; }
figcaption { margin-top: .5rem; }
@media (min-width: 64rem) { .avis { padding: 7rem 3rem; } }
</style>
