<script setup lang="ts">
const { home } = defineProps<{ home: '/espace' | '/doula' | '/admin' | '/relecture' }>()
const { t } = useI18n()
useSeoMeta({ title: () => `${t('account.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error, refresh } = await useFetch('/api/account')
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
// Une relecture qui échoue garde les dernières valeurs connues à l'écran.
const account = shallowRef(data.value!)
watch(data, (value) => {
  if (value) account.value = value
})

// Un lien de l'accueil peut ouvrir la bonne ligne
const ROWS: Record<string, string> = { dates: 'journey', semaine: 'weekly', nom: 'reviewer' }
const paused = usePaused()
const open = ref<string | null>(paused.value ? null : ROWS[String(useRoute().query.ouvrir)] ?? null)
const removed = ref(false)
const check = useTemplateRef('check')
async function confirmIdentity() {
  const confirmed = await check.value!.ask()
  if (confirmed) await refresh()
  return confirmed
}
provide(recentCheckKey, confirmIdentity)
provide(openRowKey, open)
provide(accountKey, { account, refresh: () => refresh(), open, confirmIdentity, removed })
</script>

<template>
  <AuthWindow v-if="removed">
    <AuthState
      :title="t('account.data.gone')"
      :text="t('account.data.goneText')"
      :action="t('account.data.goneAction')"
      to="/"
    />
  </AuthWindow>
  <SpaceShell
    v-else
    :home="home"
  >
    <h1>{{ t('account.title') }}</h1>
    <NuxtLink
      v-if="account.mother"
      class="lien"
      to="/espace/achats"
    >{{ t('mother.purchases') }}</NuxtLink>
    <NuxtLink
      v-if="account.mother"
      class="lien carnet"
      to="/espace/carnet"
    >{{ t('mother.notebook.title') }}</NuxtLink>
    <div
      class="front"
      :class="{ busy: open }"
    >
      <AccountProfile />
      <template v-if="account.mother && !paused">
        <AccountJourney />
        <AccountWeekly />
      </template>
      <LazyAccountReviewer v-if="home === '/relecture'" />
      <AccountSecurity />
      <AccountData v-if="account.mother" />
    </div>
    <AccountIdentity ref="check" />
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.carnet { margin-left: 1.75rem; }
/* Une façade : quatre fenêtres sur téléphone les unes sous les autres, deux par étage sur ordinateur. */
.front { display: grid; gap: 1.5rem; margin: 1.25rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .front { margin-inline: 0; padding: 2rem; gap: 2rem; } }
@media (min-width: 75rem) { .front { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2.5rem; gap: 2.5rem; } .busy { align-items: start; } }
</style>
