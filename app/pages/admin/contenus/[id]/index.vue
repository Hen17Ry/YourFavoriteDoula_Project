<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const id = useRoute().params.id as string
useSeoMeta({ title: () => `${text.list.title} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <SpaceShell home="/admin">
    <ContentEditor
      :id="id"
      home="/admin"
      :preview="`/admin/contenus/${id}/apercu`"
    />
  </SpaceShell>
</template>
