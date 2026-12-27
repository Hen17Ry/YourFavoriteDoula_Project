<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
const { data } = await useFetch('/api/content/doulas', { key: 'doulas' })
// Une seule doula : elle a déjà toute sa place sur l'accueil
if ((data.value?.length ?? 0) < 2) throw createError({ statusCode: 404, statusMessage: 'Not Found', fatal: true })
usePublicPage({ title: () => `${t('site.doulas.title')} · ${t('home.title')}`, description: () => t('site.doulas.description') })
const split = (text: string | null) => (text ?? '').split(/\n\s*\n/).filter(Boolean)
</script>

<template>
  <PublicPage
    :title="t('site.doulas.title')"
    :lead="t('site.doulas.lead')"
  >
    <article
      v-for="doula in data"
      :key="doula.id"
    >
      <PublishedImage
        :image="doula.portrait"
        sizes="(min-width: 64rem) 34rem, 100vw"
      />
      <div>
        <h2>{{ doula.firstName }}</h2>
        <p class="speaks">
          <DoulaLanguages :list="doula.languages" />
        </p>
        <p
          v-for="p in split(doula.intro)"
          :key="p"
          class="intro"
        >
          {{ p }}
        </p>
        <template
          v-for="part in (['path', 'training', 'love'] as const)"
          :key="part"
        >
          <template v-if="doula[part]">
            <h3>{{ t(`landing.doula.${part}`) }}</h3>
            <p
              v-for="p in split(doula[part])"
              :key="p"
            >
              {{ p }}
            </p>
          </template>
        </template>
        <p
          v-if="doula.isBookable"
          class="book"
        >
          <NuxtLink
            class="btn"
            to="/reserver"
          >{{ t('landing.header.book') }}</NuxtLink>
        </p>
      </div>
    </article>
  </PublicPage>
</template>

<style scoped>
article { display: grid; }
article:nth-child(even) { background: var(--craie); }
article:nth-child(odd) { background: var(--lilas); }
img { width: 100%; aspect-ratio: 4 / 5; max-height: 34rem; object-fit: cover; object-position: 50% 25%; }
article > div { padding: 2rem 1.25rem 3.5rem; }
h2 { font-size: 2.25rem; }
h3 { margin-top: 1.5rem; font-size: 1.1875rem; font-weight: 600; }
p { margin-top: .75rem; }
.speaks { margin-top: .25rem; font-weight: 600; }
.intro { font-size: 1.25rem; font-weight: 500; line-height: 1.45; }
.book { margin-top: 2rem; }
@media (min-width: 40rem) { article > div { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  article { grid-template-columns: minmax(0, 34rem) minmax(0, 1fr); align-items: start; }
  article:nth-child(even) { grid-template-columns: minmax(0, 1fr) minmax(0, 34rem); }
  article:nth-child(even) img { order: 1; }
  article:nth-child(even) > div { justify-self: end; }
  article > div { max-width: 46rem; padding: 4.5rem 3.5rem 5rem; }
  img { max-height: none; }
}
</style>
