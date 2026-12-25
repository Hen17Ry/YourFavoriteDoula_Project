<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.link.submit')} · ${t('home.title')}`, robots: 'noindex' })

// Lu une fois, retiré de l'adresse aussitôt, gardé en mémoire seulement. Ouvrir la page ne consomme rien.
const token = ref('')
const read = ref(false)
onMounted(() => {
  const value = window.location.hash.slice(1)
  window.history.replaceState(window.history.state, '', window.location.pathname)
  if (/^[\w-]{43}$/.test(value)) token.value = value
  read.value = true
})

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
      <noscript><p>{{ t('auth.link.noscript') }}</p></noscript>
      <p
        v-if="problem === 'unavailable'"
        class="notice"
        role="alert"
      >
        {{ t('auth.unavailable') }}
      </p>
      <button
        class="btn"
        type="button"
        :aria-disabled="pending || !read"
        @click="read && submit()"
      >
        {{ t('auth.link.submit') }}
      </button>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; margin-top: 1.75rem; }
.notice { margin: 1.75rem 0 0; }
</style>
