<script setup lang="ts">
definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('mother.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/mother/overview')
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
</script>

<template>
  <SpaceHome
    home="/espace"
    :title="t('mother.hello', { name: data!.firstName })"
    :text="t('mother.text')"
  />
</template>
