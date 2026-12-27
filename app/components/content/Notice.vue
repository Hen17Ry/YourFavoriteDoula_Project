<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { AuthProblem } from '~/composables/useAuthRequest'

/** Refus d'une publication, d'une relecture ou d'un envoi : ce qui bloque, et quoi faire. */
const { problem } = defineProps<{ problem: AuthProblem | null, minutes: number }>()
const known = computed(() => problem ? (text.problems as Record<string, string>)[problem] : undefined)
</script>

<template>
  <p
    v-if="known"
    class="notice"
    role="alert"
  >
    {{ known }}
  </p>
  <AccountNotice
    v-else
    :problem="problem"
    :minutes="minutes"
  />
</template>
