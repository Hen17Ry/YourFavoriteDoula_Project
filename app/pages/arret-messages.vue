<script setup lang="ts">
import text from '~~/i18n/pages/arret-messages.fr.json'

definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${text.title} · ${t('home.title')}`, robots: 'noindex' })

// Ouvrir la page n'arrête rien : un outil qui visite les liens d'un e-mail ne peut pas la désinscrire.
const { token, read } = useLinkToken()
const { pending, problem, minutes, send } = useAuthRequest()
const isDone = ref(false)
async function stop() {
  if (token.value && await send('/api/messages/unsubscribe', { token: token.value })) isDone.value = true
}
</script>

<template>
  <AuthWindow
    plain
    numbers
  >
    <AuthState
      v-if="isDone"
      :title="text.done"
      :text="text.doneText"
      :action="text.home"
      to="/"
    />
    <AuthState
      v-else-if="read && !token"
      :title="text.expired"
      :text="text.expiredText"
      :action="text.expiredAction"
      to="/connexion"
    />
    <template v-else>
      <h1>{{ text.title }}</h1>
      <p>{{ text.text }}</p>
      <p
        v-if="problem"
        class="notice"
        role="alert"
      >
        {{ problem === 'too-many' ? t('account.problem.tooMany', { n: minutes }, minutes) : text.unavailable }}
      </p>
      <button
        class="btn"
        type="button"
        :aria-disabled="pending || !read"
        @click="stop"
      >
        {{ text.submit }}
      </button>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; margin-top: 1.75rem; }
.notice { margin: 1.75rem 0 0; }
</style>
