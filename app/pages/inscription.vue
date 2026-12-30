<script setup lang="ts">
import { isFirstName } from '#shared/utils/first-name'

definePageMeta({ access: 'guest' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.signup.submit')} · ${t('home.title')}`, robots: 'noindex' })

const { query } = useRoute()
const email = useLoginEmail(), signup = useSignup()
const name = useTemplateRef('name'), address = useTemplateRef('address')
const terms = useTemplateRef<HTMLInputElement>('terms'), trap = useTemplateRef<HTMLInputElement>('trap')
const errors = reactive({ name: '', email: '', terms: '' })
const { pending, problem, minutes, send } = useAuthRequest()

async function submit() {
  if (pending.value) return
  const firstName = name.value!.read(), value = address.value!.read()
  errors.name = isFirstName(firstName) ? '' : t('auth.signup.firstNameError')
  errors.email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : t('auth.email.invalid')
  errors.terms = terms.value!.checked ? '' : t('auth.signup.termsError')
  if (errors.name) return name.value?.focus()
  if (errors.email) return address.value?.focus()
  if (errors.terms) return terms.value?.focus()
  const details = { firstName, email: value, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, terms: true as const, website: trap.value?.value ?? '' }
  if (await send('/api/auth/signup', { ...details })) {
    email.value = value
    signup.value = details
    return navigateTo({ path: '/connexion/code', query })
  }
  if (problem.value === 'invalid') {
    errors.email = t('auth.email.invalid')
    address.value?.focus()
  }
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
      <h1>{{ t('auth.signup.title') }}</h1>
      <AuthDuo />
      <!-- post : si le script n'est pas encore chargé, rien ne passe dans l'URL -->
      <form
        method="post"
        novalidate
        @submit.prevent="submit"
      >
        <FormField
          ref="name"
          name="firstName"
          kind="text"
          autocomplete="given-name"
          autocapitalize="words"
          maxlength="50"
          :label="t('auth.signup.firstName')"
          :error="errors.name"
          required
          @input="errors.name = ''"
        />
        <FormField
          ref="address"
          name="email"
          kind="email"
          :label="t('auth.email.label')"
          :error="errors.email"
          :initial="email"
          required
          @input="errors.email = ''"
        />
        <label class="check">
          <input
            ref="terms"
            type="checkbox"
            name="terms"
            required
            :aria-invalid="errors.terms ? 'true' : undefined"
            aria-describedby="terms-error"
            @change="errors.terms = ''"
          >
          <span>{{ t('auth.signup.terms') }}</span>
        </label>
        <p
          id="terms-error"
          class="wrong"
          role="alert"
        >
          {{ errors.terms }}
        </p>
        <p class="read">
          <a
            class="lien"
            href="/charte"
            target="_blank"
          >{{ t('auth.signup.charter') }}</a>
          <a
            class="lien"
            href="/confidentialite"
            target="_blank"
          >{{ t('auth.signup.privacy') }}</a>
        </p>
        <div
          class="trap"
          aria-hidden="true"
        >
          <label>{{ t('auth.signup.trap') }}<input
            ref="trap"
            name="website"
            tabindex="-1"
            autocomplete="off"
          ></label>
        </div>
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
          {{ t('auth.signup.submit') }}
        </button>
      </form>
      <p class="s">
        {{ t('auth.signup.text') }}
      </p>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; }
.s { margin-top: 1rem; }
.notice { margin-bottom: 1rem; }
.read { margin-bottom: 1rem; display: flex; flex-wrap: wrap; gap: 0 1.5rem; padding-left: 2.125rem; font-size: .9375rem; }
.wrong { padding-left: 2.125rem; font-size: .9375rem; font-weight: 600; color: var(--alerte); }
.wrong:empty { display: none; }
.trap { position: absolute; left: -100vw; width: 1px; height: 1px; overflow: hidden; }
</style>
