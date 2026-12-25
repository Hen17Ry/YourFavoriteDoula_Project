<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()

useSeoMeta({
  title: () => t('home.title'),
  description: () => t('home.promise'),
})
</script>

<template>
  <main class="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6 py-12">
    <h1 class="text-3xl font-semibold sm:text-4xl">
      {{ t('home.title') }}
    </h1>
    <p class="text-lg">
      {{ t('home.promise') }}
    </p>
    <p class="text-base">
      {{ t('home.status') }}
    </p>
  </main>
</template>
