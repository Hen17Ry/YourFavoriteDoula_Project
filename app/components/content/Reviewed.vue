<script setup lang="ts">
import { formatDate } from '#shared/utils/zones'

/** Qui a relu ce texte de santé, et quand. Rien sans vraie relecture ; sans son accord, le serveur envoie seulement « une personne soignante ». */
defineProps<{ review?: { name: string, at: string | Date } | null }>()
const { t } = useI18n()
</script>

<template>
  <p
    v-if="review"
    class="s"
  >
    {{ t('program.reviewed', { name: review.name, day: formatDate(new Date(review.at).getTime(), 'Europe/Paris') }) }}
  </p>
</template>
