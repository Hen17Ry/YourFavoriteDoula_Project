<script setup lang="ts">
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const STEPS = [['todo', '/admin'], ['team', '/admin/doulas'], ['offers', '/admin/offres'], ['sales', '/admin/ventes'], ['contents', '/admin/contenus']] as const
</script>

<template>
  <UiHelp
    home="/admin"
    :items="STEPS.map(([key, to]) => ({ image: `admin-${key}`, to, title: t(`admin.help.${key}.title`), text: t(`admin.help.${key}.text`), link: t(`admin.help.${key}.link`) }))"
  />
</template>
