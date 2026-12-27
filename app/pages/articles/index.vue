<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
const { data } = await useFetch('/api/content/articles', { key: 'articles' })
// Aucune page vide : elle n'existe qu'avec un premier article
if (!data.value?.length) throw createError({ statusCode: 404, statusMessage: 'Not Found', fatal: true })
usePublicPage({ title: () => `${t('site.articles.title')} · ${t('home.title')}`, description: () => t('site.articles.description') })
</script>

<template>
  <PublicPage
    :title="t('site.articles.title')"
    :lead="t('site.articles.lead')"
  >
    <div class="list">
      <ArticleList
        :articles="data ?? []"
        :level="2"
      />
    </div>
  </PublicPage>
</template>

<style scoped>
.list { padding: .5rem 1.25rem 4rem; }
@media (min-width: 40rem) { .list { padding-inline: 3rem; } }
@media (min-width: 64rem) { .list { max-width: 84rem; padding: 1.5rem 3.5rem 6rem; } }
</style>
