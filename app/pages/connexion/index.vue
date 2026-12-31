<script setup lang="ts">
definePageMeta({ access: 'guest' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.duo.login')} · ${t('home.title')}`, robots: 'noindex' })

const { query } = useRoute()
const email = useLoginEmail(), signup = useSignup()
const field = useTemplateRef('field')
const error = ref('')
const { pending, problem, minutes, send } = useAuthRequest()

async function submit() {
  if (pending.value) return
  const value = field.value!.read()
  error.value = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : t('auth.email.invalid')
  if (!error.value && await send('/api/auth/start', { email: value, returnTo: query.retour?.toString() })) {
    email.value = value
    signup.value = null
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
      <AuthDuo />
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
          class="notice bad"
          role="alert"
        >
          {{ t('auth.unavailable') }}
        </p>
        <button
          class="btn"
          :aria-busy="pending"
        >
          {{ t('auth.email.submit') }}
        </button>
      </form>
      <p class="s">
        {{ t('auth.email.text') }}
      </p>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; }
.s { margin-top: 1rem; }
.notice { margin-bottom: 1rem; }
</style>
