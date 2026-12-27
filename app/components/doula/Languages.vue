<script setup lang="ts">
/** « Français, anglais » : les noms viennent du navigateur ou du serveur, dans la langue de la page. */
const { list } = defineProps<{ list: string[] }>()
const { t, localeProperties } = useI18n()
const text = computed(() => {
  const names = new Intl.DisplayNames(localeProperties.value.language, { type: 'language' })
  const words = list.map(code => code === 'lsf' ? t('landing.doula.lsf') : names.of(code) ?? code).join(', ')
  return words.charAt(0).toUpperCase() + words.slice(1)
})
</script>

<template>
  <span>{{ text }}</span>
</template>
