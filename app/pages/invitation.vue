<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('invitation.title')} · ${t('home.title')}`, robots: 'noindex' })

// Le lien d'un relecteur ne change que les mots : son rôle vient du serveur
const isReviewer = useRoute().query.relecture !== undefined

// Ouvrir la page ne consomme rien : un antivirus qui suit le lien ne brûle pas l'invitation.
const { token, read } = useLinkToken()
const { pending, problem, minutes, send } = useAuthRequest()
async function submit() {
  const result = await send<{ next: string }>('/api/invitations/accept', { token: token.value })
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
      v-else-if="problem === 'expired' || problem === 'invalid' || (read && !token)"
      :title="t('invitation.expired')"
      :text="t('invitation.expiredText')"
      :action="t('invitation.expiredAction')"
      to="/connexion"
    />
    <template v-else>
      <h1>{{ t('invitation.title') }}</h1>
      <p>{{ t(isReviewer ? 'invitation.reviewer' : 'invitation.text') }}</p>
      <ol>
        <li>{{ t('invitation.factor') }}</li>
        <li v-if="isReviewer">
          {{ t('invitation.name') }}
        </li>
        <template v-else>
          <li>{{ t('invitation.hours') }}</li>
          <li>{{ t('invitation.link') }}</li>
        </template>
      </ol>
      <noscript>{{ t('auth.link.noscript') }}</noscript>
      <p
        v-if="problem"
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
        {{ t('invitation.submit') }}
      </button>
    </template>
  </AuthWindow>
</template>

<style scoped>
ol { margin: 1.25rem 0 0; padding: 0; list-style: none; counter-reset: etape; }
li { display: grid; grid-template-columns: 2rem 1fr; padding: .625rem 0; border-top: 1px solid var(--trait); counter-increment: etape; }
li::before { content: counter(etape); font-weight: 600; }
.btn { width: 100%; margin-top: 1.5rem; }
.notice { margin: 1.5rem 0 0; }
</style>
