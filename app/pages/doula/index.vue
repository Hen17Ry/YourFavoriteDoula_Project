<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/doula/overview')
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
</script>

<template>
  <SpaceHome
    home="/doula"
    :title="t('doula.hello', { name: data!.firstName })"
    :text="t('doula.text')"
  />
</template>
