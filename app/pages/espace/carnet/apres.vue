<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
// Titre neutre : il se lit dans les onglets et l'historique
useSeoMeta({ title: () => `${text.title} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <NotebookPlan type="POSTPARTUM" />
</template>
