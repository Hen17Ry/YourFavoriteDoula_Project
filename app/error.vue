<script setup lang="ts">
import type { NuxtError } from '#app'

const { error } = defineProps<{ error: NuxtError }>()

const { t, localeProperties } = useI18n()
const localePath = useLocalePath()

const paused = usePaused()
const kind = computed(() => error.status === 404 ? 'notFound' : error.status === 503 ? 'unavailable' : 'unexpected')

useHead({ htmlAttrs: { lang: () => localeProperties.value.language } })
useSeoMeta({ title: () => t(`error.${kind.value}.title`), robots: 'noindex' })
const reload = () => window.location.reload()
</script>

<template>
  <div class="facade">
    <!-- Ni rose ni logo : elle peut apparaître pendant une pause -->
    <AuthWindow
      plain
      :numbers="paused"
    >
      <h1>{{ t(`error.${kind}.title`) }}</h1>
      <p>{{ t(`error.${kind}.text`) }}</p>
      <p class="action">
        <button
          v-if="kind === 'unavailable'"
          class="btn"
          type="button"
          @click="reload"
        >
          {{ t('error.retry') }}
        </button>
        <a
          v-else
          class="lien"
          :href="localePath('/')"
        >{{ t('error.home') }}</a>
      </p>
    </AuthWindow>
  </div>
</template>

<style scoped>
.action { margin-top: 1.5rem; }
</style>
