<script setup lang="ts">
import type { AuthProblem } from '~/composables/useAuthRequest'

/** Refus ou panne qui ne concerne pas un champ précis. La saisie reste en place. */
defineProps<{ problem: AuthProblem | null, minutes: number }>()
const { t } = useI18n()
</script>

<template>
  <p
    v-if="problem === 'too-many'"
    class="notice"
    role="alert"
  >
    {{ t('account.problem.tooMany', { n: minutes }, minutes) }}
  </p>
  <p
    v-else-if="problem === 'login'"
    class="notice"
    role="alert"
  >
    {{ t('account.problem.login') }}
    <a
      class="lien"
      href="/connexion"
      target="_blank"
    >{{ t('account.problem.loginLink') }}</a>
  </p>
  <p
    v-else-if="problem === 'unavailable' || problem === 'invalid' || problem === 'expired'"
    class="notice"
    role="alert"
  >
    {{ t(`account.problem.${problem === 'unavailable' ? 'unavailable' : 'invalid'}`) }}
  </p>
</template>
