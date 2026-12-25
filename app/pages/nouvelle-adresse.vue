<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('account.newEmail.title')} · ${t('home.title')}`, robots: 'noindex' })

// Comme le lien de connexion : lu une fois, retiré de l'adresse, et rien ne change sans un geste.
const { token, read } = useLinkToken()
const { pending, problem, minutes, send } = useAuthRequest()
const next = ref('')
async function submit() {
  if (!token.value) return
  const result = await send<{ next: string }>('/api/account/email/confirm', { token: token.value })
  if (result) next.value = result.next
}
</script>

<template>
  <AuthWindow>
    <AuthState
      v-if="next"
      :title="t('account.newEmail.done')"
      :text="t('account.newEmail.doneText')"
      :action="t('account.newEmail.doneAction')"
      @action="openPage(next)"
    />
    <AuthState
      v-else-if="problem === 'too-many'"
      :title="t('auth.tooMany.title')"
      :text="t('auth.tooMany.text', { n: minutes }, minutes)"
      :action="t('auth.tooMany.action')"
      @action="problem = null"
    />
    <AuthState
      v-else-if="problem === 'login'"
      :title="t('account.newEmail.login')"
      :text="t('account.newEmail.loginText')"
      :action="t('account.newEmail.loginAction')"
      to="/connexion"
    />
    <AuthState
      v-else-if="problem === 'expired' || problem === 'invalid' || (read && !token)"
      :title="t('account.newEmail.expired')"
      :text="t('account.newEmail.expiredText')"
      :action="t('account.newEmail.expiredAction')"
      to="/connexion"
    />
    <template v-else>
      <h1>{{ t('account.newEmail.title') }}</h1>
      <p>{{ t('account.newEmail.text') }}</p>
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
        @click="submit"
      >
        {{ t('account.newEmail.submit') }}
      </button>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; margin-top: 1.75rem; }
.notice { margin: 1.75rem 0 0; }
</style>
