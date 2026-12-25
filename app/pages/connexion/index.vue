<script setup lang="ts">
definePageMeta({ access: 'guest' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.email.submit')} · ${t('home.title')}`, robots: 'noindex' })

const { query } = useRoute()
const email = useLoginEmail()
const field = useTemplateRef('field')
const error = ref('')
const { pending, problem, minutes, send } = useAuthRequest()

async function submit() {
  const value = field.value!.read()
  error.value = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : t('auth.email.invalid')
  if (!error.value && await send('/api/auth/start', { email: value })) {
    email.value = value
    return navigateTo({ path: '/connexion/code', query })
  }
  if (problem.value === 'invalid') error.value = t('auth.email.invalid')
  if (error.value) field.value?.focus()
}
</script>

<template>
  <AuthWindow>
    <AuthState
      v-if="problem === 'too-many'"
      :title="t('auth.tooMany.title')"
      :text="t('auth.tooMany.text', { n: minutes }, minutes)"
      :action="t('auth.tooMany.action')"
      @action="problem = null"
    />
    <template v-else>
      <h1>{{ t('auth.email.title') }}</h1>
      <p>{{ t('auth.email.text') }}</p>
      <!-- post : si le script n'est pas encore chargé, l'adresse ne passe jamais dans l'URL -->
      <form
        method="post"
        novalidate
        @submit.prevent="submit"
      >
        <FormField
          ref="field"
          name="email"
          kind="email"
          :label="t('auth.email.label')"
          :error="error"
          :initial="email"
          required
          @input="error = ''"
        />
        <p
          v-if="problem === 'unavailable'"
          class="notice"
          role="alert"
        >
          {{ t('auth.unavailable') }}
        </p>
        <button
          class="btn"
          :aria-disabled="pending"
        >
          {{ t('auth.email.submit') }}
        </button>
      </form>
    </template>
  </AuthWindow>
</template>

<style scoped>
form { margin-top: 1.75rem; }
.btn { width: 100%; }
</style>
