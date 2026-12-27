<script setup lang="ts">
/** Le premier article prend toute la largeur ; les autres suivent, comme les étages d'une même façade. */
interface Card { slug: string, title: string, excerpt: string, image: { file: string, alt: string, width: number, height: number } }
const { level = 3 } = defineProps<{ articles: Card[], level?: 2 | 3 }>()
</script>

<template>
  <ul class="cards">
    <li
      v-for="(article, index) in articles"
      :key="article.slug"
    >
      <PublishedImage
        :image="{ ...article.image, alt: '' }"
        :sizes="index ? '(min-width: 64rem) 36rem, 100vw' : '(min-width: 64rem) 44rem, 100vw'"
      />
      <div>
        <component :is="`h${level}`">
          <NuxtLink :to="`/articles/${article.slug}`">{{ article.title }}</NuxtLink>
        </component>
        <p>{{ article.excerpt }}</p>
      </div>
    </li>
  </ul>
</template>

<style scoped>
.cards { display: grid; gap: 2.5rem; margin-top: 2.5rem; }
li { position: relative; display: grid; align-content: start; max-width: none; }
img { width: 100%; aspect-ratio: 3 / 2; object-fit: cover; border-bottom: 10px solid var(--rose-clair); }
li > div { padding-top: 1rem; }
h2, h3 { font-size: 1.5rem; font-weight: 600; letter-spacing: -.01em; line-height: 1.2; }
/* Toute la case s'ouvre, avec un seul lien pour le clavier et la lecture d'écran */
a::after { content: ''; position: absolute; inset: 0; }
a:hover { text-decoration: underline; text-underline-offset: 5px; }
p { margin-top: .5rem; max-width: 34em; }
@media (min-width: 64rem) {
  .cards { grid-template-columns: 1fr 1fr; gap: 4rem 3rem; }
  li:first-child { grid-column: 1 / -1; grid-template-columns: 7fr 5fr; background: var(--craie); }
  li:first-child img { height: 100%; border: 0; }
  li:first-child > div { align-self: end; padding: 2.5rem 3rem 3rem; }
  li:first-child :is(h2, h3) { font-size: 2.25rem; }
}
/* La carte entière se touche ; son titre aussi, seul, avec un doigt */
h2 a, h3 a { display: inline-flex; align-items: center; min-height: 2.75rem; }
</style>
