<script setup lang="ts">
import type { NuxtError } from '#app'

const { error } = defineProps<{ error: NuxtError }>()

const { t, localeProperties } = useI18n()
const localePath = useLocalePath()

const kind = computed(() => error.status === 404 ? 'notFound' : 'unexpected')

useHead({ htmlAttrs: { lang: () => localeProperties.value.language } })
useSeoMeta({ title: () => t(`error.${kind.value}.title`), robots: 'noindex' })
</script>

<template>
  <main class="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6 py-12">
    <h1 class="text-3xl font-semibold sm:text-4xl">
      {{ t(`error.${kind}.title`) }}
    </h1>
    <p class="text-lg">
      {{ t(`error.${kind}.text`) }}
    </p>
    <p>
      <a
        class="underline underline-offset-4"
        :href="localePath('/')"
      >{{ t('error.home') }}</a>
    </p>
  </main>
</template>
