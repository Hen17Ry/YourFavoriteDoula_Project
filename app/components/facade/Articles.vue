<script setup lang="ts">
/** Trois articles, ou rien : la section n'existe pas tant qu'il n'y en a pas trois en ligne. */
const { t } = useI18n()
const landing = useLanding()
</script>

<template>
  <section
    v-if="landing?.articles.length"
    id="articles"
    class="articles"
  >
    <h2>{{ t('landing.articles.title') }}</h2>
    <ArticleList :articles="landing.articles" />
    <p>
      <NuxtLink
        class="lien"
        to="/articles"
      >{{ t('landing.articles.all') }}</NuxtLink>
    </p>
  </section>
</template>

<style scoped>
.articles { position: relative; z-index: 3; padding: 5rem 1.25rem 4rem; background: var(--rose-peche); }
h2 { font-size: clamp(2.125rem, 1.4rem + 2.6vw, 3.5rem); max-width: 11em; }
.articles > p { margin-top: 2rem; }
@media (min-width: 40rem) { .articles { padding-inline: 3rem; } }
@media (min-width: 64rem) { .articles { padding-block: 8rem 6rem; } }
</style>
