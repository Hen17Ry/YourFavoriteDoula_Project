<script setup lang="ts">
import type { AuthProblem, ProblemDetails } from '~/composables/useAuthRequest'

/** Refus d'une action de l'administrateur : ce qui bloque, et quoi faire. */
const { problem, details = {} } = defineProps<{ problem: AuthProblem | null, minutes: number, details?: ProblemDetails }>()
const { t, te } = useI18n()
const key = computed(() => problem === 'taken' && details.session !== undefined ? 'admin.problem.session' : `admin.problem.${problem}`)
</script>

<template>
  <p
    v-if="problem && te(key)"
    class="notice"
    role="alert"
  >
    {{ t(key, { n: (details.session ?? 0) + 1 }) }}
  </p>
  <AccountNotice
    v-else
    :problem="problem"
    :minutes="minutes"
  />
</template>
