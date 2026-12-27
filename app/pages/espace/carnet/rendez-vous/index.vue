<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { KIND_MAX, PLACE_MAX } from '#shared/utils/notebook'
import { formatMoment, getZoneCity } from '#shared/utils/zones'

/** Les rendez-vous avec ses soignants. Bleu brume et sous un autre titre que l'agenda de la doula. */
definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${text.title} · ${t('home.title')}`, robots: 'noindex' })
const paused = usePaused()
const { data, error, refresh } = await useFetch('/api/mother/notebook/visits')
const list = useKept(data, error)
const now = computed(() => Date.parse(list.value.now))
const groups = computed(() => [
  { title: text.visit.coming, items: list.value.visits.filter(({ startsAt }) => startsAt && Date.parse(startsAt) > now.value) },
  { title: text.visit.undated, items: list.value.visits.filter(({ startsAt }) => !startsAt) },
  { title: text.visit.past, items: list.value.visits.filter(({ startsAt }) => startsAt && Date.parse(startsAt) <= now.value).reverse() },
].filter(({ items }) => items.length))

const isAdding = ref(false), problemText = ref('')
const form = reactive({ kind: '', place: '', day: '', time: '' })
const { pending, problem, minutes, send } = useAuthRequest()
const first = useTemplateRef('first'), opener = useTemplateRef('opener')
async function open(value: boolean) {
  isAdding.value = value
  await nextTick()
  if (value) first.value?.focus()
  else opener.value?.focus()
}
async function add() {
  problemText.value = Boolean(form.day) === Boolean(form.time) ? '' : text.visit.both
  if (problemText.value) return
  const result = await send<{ id: string }>('/api/mother/notebook/visits', { kind: form.kind, place: form.place, when: toWhen(form.day, form.time) })
  if (result) return navigateTo(`/espace/carnet/rendez-vous/${result.id}`)
  if (problem.value === 'full') problemText.value = text.visit.full
}
</script>

<template>
  <SpaceShell
    home="/espace"
    :night="!paused"
  >
    <div class="page">
      <NuxtLink
        class="lien back"
        to="/espace/carnet"
      ><span
        class="icon icon-back"
        aria-hidden="true"
      />{{ text.back }}</NuxtLink>
      <h1>{{ text.visits }}</h1>
      <p v-if="list.content && !paused">
        {{ list.content.opening }}
      </p>
      <p>{{ text.visit.listText }}</p>
      <p v-if="!paused">
        {{ text.visit.doula }} <NuxtLink
          class="lien"
          to="/espace/rendez-vous"
        >{{ text.visit.doulaLink }}</NuxtLink>
      </p>
      <p
        v-if="list.content?.isDraft && !paused"
        class="valider"
      >
        {{ text.draft }}
      </p>
      <NotebookConsent
        v-if="!list.accepted && list.canStart"
        @accepted="refresh()"
      />
      <p v-else-if="!list.canStart && !list.visits.length">
        {{ text.closed }} <NuxtLink
          class="lien"
          to="/reserver"
        >{{ text.closedLink }}</NuxtLink>
      </p>
      <template v-else-if="list.canStart">
        <button
          v-if="!isAdding"
          ref="opener"
          class="btn"
          type="button"
          @click="open(true)"
        >
          {{ text.visit.add }}
        </button>
        <form
          v-else
          class="add"
          novalidate
          @submit.prevent="add"
        >
          <div class="field wide">
            <label for="kind">{{ text.visit.kind }}</label>
            <input
              id="kind"
              ref="first"
              v-model="form.kind"
              :maxlength="KIND_MAX"
              autocomplete="off"
              aria-describedby="kind-help"
            >
            <p id="kind-help">
              {{ list.content?.kinds.length ? text.visit.kindHelp.replace('{examples}', list.content.kinds.join(', ')) : text.visit.placeHelp }}
            </p>
          </div>
          <div class="field">
            <label for="day">{{ text.visit.day }}</label>
            <input
              id="day"
              v-model="form.day"
              type="date"
            >
          </div>
          <div class="field">
            <label for="time">{{ text.visit.time }}</label>
            <input
              id="time"
              v-model="form.time"
              type="time"
              aria-describedby="zone"
            >
            <p id="zone">
              {{ text.visit.zone.replace('{city}', getZoneCity(list.timezone)) }}
            </p>
          </div>
          <div class="field wide">
            <label for="place">{{ text.visit.place }}</label>
            <input
              id="place"
              v-model="form.place"
              :maxlength="PLACE_MAX"
              autocomplete="off"
              aria-describedby="place-help"
            >
            <p id="place-help">
              {{ text.visit.placeHelp }}
            </p>
          </div>
          <p
            v-if="problemText"
            class="notice wide"
            role="alert"
          >
            {{ problemText }}
          </p>
          <AccountNotice
            v-else
            class="wide"
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            class="wide"
            :label="text.visit.addSubmit"
            :pending="pending"
            @cancel="open(false)"
          />
        </form>
      </template>
      <p v-if="!list.visits.length && list.accepted">
        {{ text.visit.none }}
      </p>
      <section
        v-for="group in groups"
        :key="group.title"
      >
        <h2>{{ group.title }}</h2>
        <ul>
          <li
            v-for="visit in group.items"
            :key="visit.id"
          >
            <NuxtLink :to="`/espace/carnet/rendez-vous/${visit.id}`">
              <strong>{{ visit.kind || text.visit.untitled }}</strong>
              <span v-if="visit.startsAt">{{ formatMoment(Date.parse(visit.startsAt), visit.timezone) }}</span>
              <span v-if="visit.open">{{ t('mother.notebook.questions', { n: visit.open }, visit.open) }}</span>
            </NuxtLink>
          </li>
        </ul>
      </section>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; justify-items: start; gap: 1.25rem; max-width: 44rem; }
.back { gap: .5rem; }
h1 { font-size: 1.875rem; }
h2 { font-size: 1.375rem; }
section { width: 100%; }
.add { display: grid; gap: 1rem; width: 100%; padding: 1.25rem; background: var(--brume); }
.field p { margin-top: .25rem; }
li + li { border-top: 2px solid var(--brume); }
li a { display: grid; gap: .125rem; padding: .875rem 0 .875rem 1rem; color: inherit; text-decoration: none; border-left: 8px solid var(--brume); }
li a:hover strong { text-decoration: underline; text-underline-offset: 5px; }
strong { font-size: 1.1875rem; font-weight: 600; }
span:first-letter { text-transform: uppercase; }
@media (min-width: 40rem) { .add { grid-template-columns: 1fr 1fr; } .wide { grid-column: 1 / -1; } }
@media (min-width: 48rem) { h1 { font-size: 2.5rem; } }
</style>
