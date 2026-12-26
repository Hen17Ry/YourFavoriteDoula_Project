<script setup lang="ts">
const { everywhere = false } = defineProps<{ label: string, everywhere?: boolean }>()
const { t } = useI18n()
const { problem, send } = useAuthRequest()

async function logout() {
  await send(everywhere ? '/api/auth/logout-all' : '/api/auth/logout')
  // « login » : la session était déjà finie.
  if (!problem.value || problem.value === 'login') {
    forgetDrafts()
    return openPage('/connexion')
  }
}

// Le bouton « Retour » ne doit pas montrer une page privée gardée par le navigateur.
const reload = (event: PageTransitionEvent) => event.persisted && window.location.reload()
onMounted(() => window.addEventListener('pageshow', reload))
onBeforeUnmount(() => window.removeEventListener('pageshow', reload))
</script>

<template>
  <button
    class="lien"
    type="button"
    @click="logout"
  >
    {{ label }}
  </button>
  <span
    v-if="problem && problem !== 'login'"
    role="alert"
  >{{ t('auth.logoutError') }}</span>
</template>
