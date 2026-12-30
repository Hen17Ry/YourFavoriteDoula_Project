<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

const { current } = defineProps<{ current: 'contents' | 'testimonials' | 'publication' }>()
const TABS = [['/admin/contenus', 'contents', text.list.tab], ['/admin/avis', 'testimonials', text.list.testimonials], ['/admin/publication', 'publication', text.list.publication]] as const
</script>

<template>
  <UiTabs
    :label="$t('space.contents')"
    :tabs="TABS.map(([to, key, label]) => ({ to, label, current: current === key }))"
  />
</template>
