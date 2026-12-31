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
    <UiTop :title="t('account.title')" />
    <div
      class="panels"
    >
      <AccountProfile />
      <template v-if="account.mother && !paused">
        <AccountJourney />
        <AccountWeekly />
      </template>
      <AccountDevice v-if="account.pushKey && !paused" />
      <LazyAccountReviewer v-if="home === '/relecture'" />
      <AccountSecurity />
      <AccountData v-if="account.mother" />
    </div>
    <AccountIdentity ref="check" />
  </SpaceShell>
</template>

<style scoped>
.panels { display: grid; gap: 2.5rem; align-items: start; }
@media (min-width: 75rem) { .panels { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3rem 4rem; } }
</style>
