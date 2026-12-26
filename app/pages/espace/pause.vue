<script setup lang="ts">
import text from '~~/i18n/pages/pause.fr.json'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${text.ask.title} · ${t('home.title')}`, robots: 'noindex' })
const paused = usePaused()
// Déjà en pause : tout est sur l'accueil
if (paused.value) await navigateTo('/espace', { replace: true })

const { data, error } = await useFetch('/api/mother/pause')
const state = useKept(data, error)
const say = (words: string) => words.replace('{doula}', state.value.doula ?? '')
const noContact = ref(false)
const { pending, problem, minutes, send } = useAuthRequest()
const ask = () => send('/api/mother/pause', { contact: !noContact.value })
async function confirm() {
  // Une coupure d'une seconde ne doit pas lui demander un second geste. Demander deux fois ne change rien de plus.
  if (!await ask()) {
    if (problem.value !== 'unavailable') return
    await new Promise(resolve => setTimeout(resolve, 1000))
    if (!await ask()) return
  }
  paused.value = true
  await navigateTo('/espace')
}
</script>

<template>
  <SpaceShell
    home="/espace"
    calm
  >
    <form
      class="quiet"
      @submit.prevent="confirm"
    >
      <h1>{{ text.ask.title }}</h1>
      <p class="lead">
        {{ text.ask.lead }}
      </p>
      <h2>{{ text.ask.what }}</h2>
      <ul>
        <li>{{ text.ask.messages }}</li>
        <li v-if="state.hasPayments">
          {{ text.ask.payments }}
        </li>
        <li v-if="state.doula">
          {{ say(text.ask.doula) }}
        </li>
        <li v-if="state.hasGroup">
          {{ text.ask.group }}
        </li>
        <li>{{ text.ask.space }}</li>
        <li>{{ text.ask.resume }}</li>
      </ul>
      <p>{{ text.ask.still }}</p>
      <label
        v-if="state.doula"
        class="check"
      >
        <input
          v-model="noContact"
          type="checkbox"
          name="contact"
        >
        <span>{{ say(text.ask.contact) }}</span>
      </label>
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
      <button
        class="btn"
        :aria-disabled="pending"
      >
        {{ pending ? t('account.saving') : text.ask.confirm }}
      </button>
      <NuxtLink
        class="lien"
        to="/espace"
      >{{ text.ask.back }}</NuxtLink>
    </form>
  </SpaceShell>
</template>

<style scoped>
.quiet { display: grid; justify-items: start; gap: 1.25rem; max-width: 42rem; font-size: 1.1875rem; line-height: 1.6; }
h1 { font-size: 2rem; }
h2 { margin-top: .75rem; font-size: 1.375rem; }
.lead { font-size: 1.375rem; line-height: 1.45; }
ul { display: grid; gap: .875rem; }
li { padding-left: 1.125rem; border-left: 4px solid var(--rose-clair); }
.btn { width: 100%; max-width: 24rem; margin-top: .5rem; transition: none; }
@media (min-width: 48rem) { .quiet { font-size: 1.25rem; } h1 { font-size: 2.75rem; } .lead { font-size: 1.5rem; } }
</style>
