<script setup lang="ts">
import type { Block } from '#shared/utils/blocks'

/** Un article entier, sur le site et dans l'aperçu. */
defineProps<{ article: { title: string, author: string, image: { file: string, alt: string, width: number, height: number } | null, body: Block[], sources: { name: string, url: string }[], updatedAt: string, review: { name: string, at: string } | null } }>()
const { t, localeProperties } = useI18n()
const day = (date: string) => formatLongDay(date, localeProperties.value.language)
</script>

<template>
  <article>
    <PublishedImage
      v-if="article.image"
      :image="article.image"
      sizes="(min-width: 64rem) 60rem, 100vw"
      eager
    />
    <p class="by">
      {{ t('site.articles.by', { name: article.author, date: day(article.updatedAt) }) }}
      <span v-if="article.review">{{ t('site.articles.reviewed', { name: article.review.name, date: day(article.review.at) }) }}</span>
    </p>
    <!-- Avant le texte : on lit un article sur sa santé quand on a un doute -->
    <p class="alert">
      {{ t('site.articles.alert') }} <a
        class="lien"
        href="/signes-alerte"
      >{{ t('landing.pied.alert') }}</a>
    </p>
    <ContentBlocks
      class="text"
      :blocks="article.body"
    />
    <section class="sources">
      <h2>{{ t('site.articles.sources') }}</h2>
      <ul>
        <li
          v-for="source in article.sources"
          :key="source.url"
        >
          <a
            :href="source.url"
            rel="noopener noreferrer"
          >{{ source.name }}</a>
        </li>
      </ul>
    </section>
    <p class="next">
      {{ t('site.articles.call') }} <NuxtLink
        class="lien"
        to="/reserver"
      >{{ t('landing.header.book') }}</NuxtLink>
    </p>
    <p>
      <NuxtLink
        class="lien"
        to="/articles"
      >{{ t('landing.articles.all') }}</NuxtLink>
    </p>
  </article>
</template>

<style scoped>
article { padding-bottom: 4rem; }
article > * { margin-inline: 1.25rem; }
article > img { width: 100%; margin: 0; aspect-ratio: 3 / 2; max-height: 34rem; object-fit: cover; }
.by { margin-top: 1.25rem; }
.by span { display: block; }
.alert { margin-top: 1.25rem; padding: .875rem 1.25rem; background: var(--lilas); font-weight: 500; }
.text { margin-top: 2rem; font-size: 1.1875rem; line-height: 1.65; }
.sources { margin-top: 3.5rem; padding-top: 1.25rem; border-top: 3px solid var(--rose-clair); }
.sources h2 { font-size: 1.25rem; }
.sources a { display: inline-flex; align-items: center; overflow-wrap: anywhere; text-decoration: underline; text-underline-offset: 4px; }
.next { margin-top: 2.5rem; }
@media (min-width: 40rem) { article > * { margin-inline: 3rem; } }
@media (min-width: 64rem) {
  article { display: grid; grid-template-columns: minmax(3.5rem, 1fr) minmax(0, 42rem) minmax(3.5rem, 1fr); }
  article > * { grid-column: 2; margin-inline: 0; }
  article > img { grid-column: 1 / -1; justify-self: center; width: min(100%, 72rem); }
}
@media print { .next, .alert { display: none; } }
</style>
