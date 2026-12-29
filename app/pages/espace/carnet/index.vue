<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { PLAN_KINDS, PLAN_PATHS } from '#shared/utils/notebook'
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${text.title} · ${t('home.title')}`, robots: 'noindex' })
const paused = usePaused()
const { data, error, refresh } = await useFetch('/api/mother/notebook')
const book = useKept(data, error)
const planOf = (kind: typeof PLAN_KINDS[number]) => book.value.plans.find(({ type }) => type === kind)
const isEmpty = computed(() => !book.value.plans.length && !book.value.visits.count)
const status = ref(''), title = useTemplateRef('title')
async function erased() {
  await refresh()
  status.value = text.erase.done
  await nextTick()
  title.value?.focus()
}
</script>

<template>
  <SpaceShell
    home="/espace"
    :night="!paused"
  >
    <div class="page">
      <h1
        ref="title"
        tabindex="-1"
      >
        {{ text.title }}
      </h1>
      <p role="status">
        {{ status }}
      </p>
      <p class="lead">
        {{ paused ? text.pausedLead : text.lead }}
      </p>
      <NotebookConsent
        v-if="!book.accepted && book.canStart && !paused"
        @accepted="refresh()"
      />
      <p v-else-if="!book.canStart && isEmpty && !paused">
        {{ text.closed }} <NuxtLink
          class="lien"
          to="/reserver"
        >{{ text.closedLink }}</NuxtLink>
      </p>
      <ul class="rooms">
        <template
          v-for="kind in PLAN_KINDS"
          :key="kind"
        >
          <li v-if="!paused || planOf(kind)">
            <h2>{{ paused ? text.plans[kind].quiet : text.plans[kind].name }}</h2>
            <p v-if="!paused">
              {{ book.ready[kind] || planOf(kind) ? text.plans[kind].text : text.notReady }}
            </p>
            <NuxtLink
              v-if="book.ready[kind] || planOf(kind)"
              class="lien"
              :to="PLAN_PATHS[kind]"
              :aria-label="`${text.open} : ${paused ? text.plans[kind].quiet : text.plans[kind].name}`"
            >{{ text.open }}</NuxtLink>
          </li>
        </template>
        <li class="visits">
          <h2>{{ text.visits }}</h2>
          <p>{{ book.visits.next ? text.nextVisit.replace('{when}', formatMoment(Date.parse(book.visits.next.startsAt), book.visits.next.timezone)) : text.visitsText }}</p>
          <NuxtLink
            class="lien"
            to="/espace/carnet/rendez-vous"
            :aria-label="`${text.open} : ${text.visits}`"
          >{{ text.open }}</NuxtLink>
        </li>
      </ul>
      <p v-if="!paused">
        {{ text.role }}
      </p>
      <NotebookRemove
        v-if="book.accepted"
        :label="text.erase.open"
        :note="text.erase.text"
        :confirm="text.erase.confirm"
        url="/api/mother/notebook/consent"
        method="DELETE"
        :body="{ erase: true }"
        @removed="erased"
      >
        <p>{{ text.erase.keep }}</p>
        <ul class="copies">
          <li
            v-for="plan in book.plans.filter(({ isStarted }) => isStarted)"
            :key="plan.id"
          >
            <NuxtLink
              class="lien"
              :to="`/espace/feuille/${plan.id}`"
            >{{ text.erase.print.replace('{plan}', paused ? text.plans[plan.type].quiet : text.plans[plan.type].name) }}</NuxtLink>
          </li>
          <li>
            <NuxtLink
              class="lien"
              to="/espace/compte"
            >{{ text.erase.export }}</NuxtLink>
          </li>
        </ul>
      </NotebookRemove>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; gap: 1.25rem; max-width: 60rem; }
h1 { font-size: 2rem; }
h1:focus { outline: none; }
h2 { font-size: 1.375rem; }
.lead { font-size: 1.1875rem; }
[role=status] { font-weight: 600; }
[role=status]:empty { display: none; }
/* Trois rebords de fenêtre. Celui des soignants est bleu brume, jamais rose : ce n'est pas l'agenda de la doula */
.rooms { display: grid; gap: 1.5rem; }
.rooms > li { display: grid; justify-items: start; align-content: start; gap: .375rem; padding: 1.25rem 1.25rem .75rem; background: linear-gradient(var(--aube), var(--craie)); border-bottom: 10px solid var(--rose); }
.visits { background: linear-gradient(var(--brume), var(--craie)); border-color: var(--lilas-profond); }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } }
@media (min-width: 64rem) { .rooms { grid-template-columns: 1fr 1fr; } .visits { grid-column: 1 / -1; } }
</style>
