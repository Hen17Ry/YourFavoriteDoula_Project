<script setup lang="ts">
import text from '~~/i18n/pages/pause.fr.json'
import { formatMoment } from '#shared/utils/zones'

const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/mother/pause')
const state = useKept(data, error)
const say = (words: string) => words.replace('{doula}', state.value.doula ?? '')
const contact = computed(() => state.value.pause?.contact ?? true)

const saveContact = useAuthRequest(), dates = useAuthRequest(), resume = useAuthRequest()
const status = ref(''), erased = ref('')
async function choose(value: boolean) {
  status.value = ''
  if (!await saveContact.send('/api/mother/pause', { contact: value })) return
  await refresh()
  status.value = text.home.contactSaved
}
async function erase() {
  if (!await dates.send('/api/account/journey', {}, 'DELETE')) return
  await refresh()
  erased.value = text.home.datesGone
}
const isResuming = ref(false)
const what = useTemplateRef('what')
async function open(value: boolean) {
  isResuming.value = value
  await nextTick()
  if (value) what.value?.focus()
}
const { localeProperties } = useI18n()
const resumed = ref<{ ends: string | null } | null>(null)
const again = useTemplateRef('again')
async function restart() {
  const result = await resume.send<{ accessEnds: string | null }>('/api/mother/pause', {}, 'DELETE')
  if (!result) return
  const { accessEnds } = result
  resumed.value = { ends: accessEnds && new Intl.DateTimeFormat(localeProperties.value.language, { dateStyle: 'long', timeZone: state.value.timezone }).format(new Date(accessEnds)) }
  await nextTick()
  again.value?.focus()
}
// Le reste de l'écran ne change qu'à son prochain geste : la réponse reste lisible
const leave = () => usePaused().value = false
</script>

<template>
  <div
    v-if="resumed"
    class="quiet"
  >
    <h1
      ref="again"
      tabindex="-1"
    >
      {{ text.home.resumedTitle }}
    </h1>
    <p class="lead">
      {{ resumed.ends ? text.home.resumedEnd.replace('{date}', resumed.ends) : text.home.resumedPlain }}
    </p>
    <p class="next">
      {{ text.home.resumedDates }}
    </p>
    <!-- La ligne des dates est déjà ouverte -->
    <NuxtLink
      class="btn"
      to="/espace/compte?ouvrir=dates"
      @click="leave"
    >{{ text.home.resumedNext }}</NuxtLink>
  </div>
  <div
    v-else
    class="quiet"
  >
    <header>
      <h1>{{ text.home.title }}</h1>
      <p class="lead">
        {{ text.home.lead }}
      </p>
    </header>
    <section v-if="state.doula">
      <h2>{{ say(text.home.doula) }}</h2>
      <p>{{ contact ? text.home.canWrite : text.home.noWrite }}</p>
      <NuxtLink
        class="btn"
        to="/espace/messages"
      >{{ say(text.home.write) }}</NuxtLink>
      <button
        class="lien"
        type="button"
        :aria-disabled="saveContact.pending.value"
        @click="choose(!contact)"
      >
        {{ contact ? text.home.refuse : text.home.allow }}
      </button>
      <p role="status">
        {{ status }}
      </p>
      <AccountNotice
        :problem="saveContact.problem.value"
        :minutes="saveContact.minutes.value"
      />
    </section>
    <section>
      <h2>{{ text.home.agenda }}</h2>
      <template v-if="state.next.length">
        <p>{{ text.home.agendaText }}</p>
        <ul>
          <li
            v-for="item in state.next"
            :key="item.id"
          >
            {{ formatMoment(Date.parse(item.startsAt), state.timezone) }}
          </li>
        </ul>
        <NuxtLink
          class="lien"
          to="/espace/rendez-vous"
        >{{ text.home.agendaLink }}</NuxtLink>
      </template>
      <p v-else>
        {{ text.home.agendaNone }}
      </p>
    </section>
    <section>
      <h2>{{ text.home.listen }}</h2>
      <p>{{ text.home.listenText }}</p>
      <PauseListening :country="state.country" />
      <p>
        {{ text.home.numbers }} : <a
          class="lien"
          href="/numeros"
        >{{ t('space.numbers') }}</a>
      </p>
    </section>
    <section v-if="state.hasDates || erased">
      <h2>{{ text.home.dates }}</h2>
      <template v-if="state.hasDates">
        <p>{{ text.home.datesText }}</p>
        <button
          class="lien"
          type="button"
          :aria-disabled="dates.pending.value"
          @click="erase"
        >
          {{ text.home.datesErase }}
        </button>
      </template>
      <p role="status">
        {{ erased }}
      </p>
      <AccountNotice
        :problem="dates.problem.value"
        :minutes="dates.minutes.value"
      />
    </section>
    <section>
      <h2>{{ text.home.resume }}</h2>
      <template v-if="!isResuming">
        <p>{{ text.home.resumeText }}</p>
        <button
          class="lien"
          type="button"
          @click="open(true)"
        >
          {{ text.home.resumeOpen }}
        </button>
      </template>
      <form
        v-else
        @submit.prevent="restart"
      >
        <p
          ref="what"
          tabindex="-1"
        >
          {{ text.home.resumeWhat }}
        </p>
        <p v-if="state.hasPayments">
          {{ text.home.resumePayments }}
        </p>
        <AccountNotice
          :problem="resume.problem.value"
          :minutes="resume.minutes.value"
        />
        <AccountActions
          :label="text.home.resumeSubmit"
          :pending="resume.pending.value"
          :back="text.home.resumeBack"
          @cancel="open(false)"
        />
      </form>
    </section>
  </div>
</template>

<style scoped>
.quiet { display: grid; max-width: 42rem; font-size: 1.1875rem; line-height: 1.6; }
h1 { font-size: 2.25rem; }
h2 { font-size: 1.5rem; }
.lead { margin-top: .75rem; font-size: 1.375rem; line-height: 1.45; }
section { display: grid; justify-items: start; gap: .75rem; padding: 2rem 0; }
section + section { border-top: 2px solid var(--rose-clair); }
section li::first-letter { text-transform: uppercase; }
form { display: grid; gap: .75rem; }
form p:focus, h1:focus { outline: none; }
.next { margin: 1.5rem 0 .75rem; }
.quiet > .btn { justify-self: start; }
.btn { transition: none; }
.btn + .lien { margin-top: .25rem; }
[role=status] { font-weight: 600; }
[role=status]:empty { display: none; }
@media (min-width: 48rem) { .quiet { font-size: 1.25rem; } h1 { font-size: 3rem; } .lead { font-size: 1.5rem; } h2 { font-size: 1.75rem; } }
</style>
