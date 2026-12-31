<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { t } = useI18n()
const STEPS = [['hours', '/doula/agenda/horaires'], ['call', '/doula/agenda/appels'], ['room', '/doula/agenda'], ['mother', '/doula/mamans'], ['messages', '/doula/messages'], ['profile', '/doula/profil']] as const
</script>

<template>
  <UiHelp
    home="/doula"
    :items="STEPS.map(([key, to]) => ({ image: `doula-${key}`, to, title: t(`doula.guide.${key}.title`), text: t(`doula.guide.${key}.text`), link: t(`doula.guide.${key}.link`) }))"
  />
</template>
