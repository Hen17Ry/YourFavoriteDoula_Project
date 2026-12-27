<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
const slug = String(useRoute().params.slug)
const { data: article, error } = await useFetch('/api/content/article', { key: `article-${slug}`, query: { slug } })
if (error.value || !article.value) throw createError({ statusCode: 404, statusMessage: 'Not Found', fatal: true })
usePublicPage({ title: () => `${article.value?.title} · ${t('home.title')}`, description: () => article.value?.excerpt ?? '' })
const site = useState('site-url', () => '')
useSeoMeta({ ogType: 'article', ogImage: `${site.value}${getImage(article.value.image.file, 960)}`, ogImageAlt: article.value.image.alt, ogImageWidth: null, ogImageHeight: null })
// Seulement ce que la page montre aussi. « < » est réécrit : un titre ne peut pas fermer ce bloc.
useHead({ script: [{ type: 'application/ld+json', innerHTML: JSON.stringify({
  '@context': 'https://schema.org', '@type': 'Article', 'headline': article.value.title, 'description': article.value.excerpt, 'inLanguage': 'fr',
  'author': { '@type': 'Person', 'name': article.value.author }, 'dateModified': article.value.updatedAt.slice(0, 10), 'mainEntityOfPage': `${site.value}/articles/${slug}`,
}).replaceAll('<', '\\u003c') }] })
</script>

<template>
  <PublicPage
    v-if="article"
    :title="article.title"
    :lead="article.excerpt"
  >
    <ArticleFull :article="article" />
  </PublicPage>
</template>
