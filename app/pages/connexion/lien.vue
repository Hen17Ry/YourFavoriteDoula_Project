<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.link.submit')} · ${t('home.title')}`, robots: 'noindex' })

// Ouvrir la page ne consomme rien.
const { token, read } = useLinkToken()
const { pending, problem, minutes, send } = useAuthRequest()
async function submit() {
  const result = await send<{ next: string }>('/api/auth/link', { token: token.value })
  if (result) return openPage(result.next)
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
    <AuthState
      v-else-if="problem === 'expired' || problem === 'invalid'"
      :title="t('auth.expired.title')"
      :text="t('auth.expired.text')"
      :action="t('auth.expired.action')"
      to="/connexion"
    />
    <AuthState
      v-else-if="read && !token"
      :title="t('auth.missing.title')"
      :text="t('auth.missing.text')"
      :action="t('auth.missing.action')"
      to="/connexion"
    />
    <template v-else>
      <h1>{{ t('auth.link.title') }}</h1>
      <p>{{ t('auth.link.text') }}</p>
      <noscript>{{ t('auth.link.noscript') }}</noscript>
      <p
        v-if="problem === 'unavailable'"
        class="notice bad"
        role="alert"
      >
        {{ t('auth.unavailable') }}
      </p>
      <button
        class="btn"
        type="button"
        :aria-busy="pending"
        :aria-disabled="!read"
        @click="read && submit()"
      >
        {{ t('auth.link.submit') }}
      </button>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; margin-top: 1.5rem; }
.notice { margin-top: 1.5rem; }
</style>
