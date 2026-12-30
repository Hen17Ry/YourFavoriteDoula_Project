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
/** La date va avec l'heure : le message se lit sous le champ qui manque. */
const missing = ref<'' | 'day' | 'time'>('')
const form = reactive({ kind: '', place: '', day: '', time: '' })
const { pending, problem, minutes, send } = useAuthRequest()
watch(form, () => missing.value = '')
const first = useTemplateRef('first'), opener = useTemplateRef('opener')
async function open(value: boolean) {
  isAdding.value = value
  await nextTick()
  if (value) first.value?.focus()
  else opener.value?.focus()
}
async function add() {
  problemText.value = ''
  missing.value = form.day && !form.time ? 'time' : form.time && !form.day ? 'day' : ''
  if (missing.value) return document.getElementById(missing.value)?.focus()
  const result = await send<{ id: string }>('/api/mother/notebook/visits', { kind: form.kind, place: form.place, when: toWhen(form.day, form.time) })
  if (result) return navigateTo(`/espace/rendez-vous/medicaux/${result.id}`)
  if (problem.value === 'full') problemText.value = text.visit.full
}
</script>

<template>
  <SpaceShell
    home="/espace"
    :night="!paused"
  >
    <UiTop :title="t('agenda.title')" />
    <AgendaTabs current="medical" />
    <div class="page">
      <p>
        {{ text.visit.listText }}
      </p>
      <p
        v-if="list.content && !paused"
        class="s"
      >
        {{ list.content.opening }}
      </p>
      <p
        v-if="list.content?.isDraft && !paused"
        class="valider"
      >
        {{ text.draft }}
      </p>
      <ContentReviewed
        v-if="!paused"
        :review="list.content?.review"
      />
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
              :aria-invalid="missing === 'day' ? 'true' : undefined"
              aria-describedby="day-error"
            >
            <p
              id="day-error"
              class="error"
              role="alert"
            >
              {{ missing === 'day' ? text.visit.noDay : '' }}
            </p>
          </div>
          <div class="field">
            <label for="time">{{ text.visit.time }}</label>
            <input
              id="time"
              v-model="form.time"
              type="time"
              :aria-invalid="missing === 'time' ? 'true' : undefined"
              aria-describedby="zone time-error"
            >
            <p
              id="time-error"
              class="error"
              role="alert"
            >
              {{ missing === 'time' ? text.visit.noTime : '' }}
            </p>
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
      <p v-if="!list.visits.length && list.accepted && !isAdding">
        {{ text.visit.none }}
      </p>
      <section
        v-for="group in groups"
        :key="group.title"
      >
        <h2>{{ group.title }}</h2>
        <div class="rows">
          <UiRow
            v-for="visit in group.items"
            :key="visit.id"
            :title="visit.kind || text.visit.untitled"
            :text="[visit.startsAt && formatMoment(Date.parse(visit.startsAt), visit.timezone), visit.open && t('mother.notebook.questions', { n: visit.open }, visit.open)].filter(Boolean).join(', ')"
            :to="`/espace/rendez-vous/medicaux/${visit.id}`"
            icon="calendar-check"
            tint="sauge"
          />
        </div>
      </section>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; justify-items: start; gap: 1.25rem; max-width: 46rem; }
section { width: 100%; }
.add { display: grid; gap: 1rem; width: 100%; padding: 1.375rem; background: var(--voile); border-radius: 20px; }
.field p { margin-top: .25rem; font-size: .875rem; color: var(--gris); }
@media (min-width: 40rem) { .add { grid-template-columns: 1fr 1fr; } .wide { grid-column: 1 / -1; } }
</style>
