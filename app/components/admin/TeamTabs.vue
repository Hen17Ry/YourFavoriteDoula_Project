<script setup lang="ts">
defineProps<{ current: 'doulas' | 'reviewers' }>()
const { t } = useI18n()
</script>

<template>
  <UiTabs
    :label="t('space.team')"
    :tabs="[{ to: '/admin/doulas', label: t('admin.doulas.title'), current: current === 'doulas' }, { to: '/admin/doulas/relecteurs', label: t('admin.doulas.reviewers'), current: current === 'reviewers' }]"
  />
</template>
