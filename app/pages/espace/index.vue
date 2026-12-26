<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('mother.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/mother/overview')
const home = useKept(data, error)
const next = computed(() => home.value.current?.next ? formatMoment(Date.parse(home.value.current.next), home.value.timezone) : '')
</script>

<template>
  <SpaceHome
    home="/espace"
    :title="t('mother.hello', { name: home.firstName })"
    :text="t('mother.text')"
  >
    <template v-if="home.current">
      <h2>{{ t('mother.offer') }}</h2>
      <p>{{ home.current.offer }}. {{ t('sale.with', { doula: home.current.doula }) }}</p>
      <p v-if="next">
        {{ t('doula.clients.next', { when: next }) }}
      </p>
    </template>
    <p
      v-if="home.isLate"
      class="notice"
    >
      {{ t('mother.late') }}
    </p>
    <NuxtLink
      v-if="home.current || home.isLate"
      class="lien"
      to="/espace/achats"
    >{{ t('mother.see') }}</NuxtLink>
  </SpaceHome>
</template>

<style scoped>
h2 { margin-top: 2rem; font-size: 1.5rem; }
h2 + p { margin-top: .5rem; }
.notice { margin-top: 1rem; }
.lien { margin-top: .75rem; }
</style>
