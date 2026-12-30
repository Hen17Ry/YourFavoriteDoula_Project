<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'

/** Le message de la semaine, tel qu'elle l'a reçu. Le choix de le recevoir est une ligne de l'accueil. */
defineProps<{ weekly: Extract<InternalApi['/api/mother/overview']['get']['weekly'], { state: 'message' }> }>()
const { t } = useI18n()
</script>

<template>
  <section>
    <h2>{{ weekly.title }}</h2>
    <p
      v-for="(line, index) in weekly.body.split(/\n+/)"
      :key="index"
    >
      {{ line }}
    </p>
    <p
      v-if="weekly.action"
      class="action"
    >
      {{ weekly.action }}
    </p>
    <NuxtLink
      v-if="weekly.link"
      class="lien"
      :to="weekly.link"
      :external="!weekly.link.startsWith('/espace')"
    >{{ t('mother.weekly.open') }}</NuxtLink>
    <ContentReviewed :review="weekly.review" />
  </section>
</template>

<style scoped>
h2 { font-size: 1.25rem; }
p { margin-top: .375rem; }
.action { font-weight: 600; }
</style>
