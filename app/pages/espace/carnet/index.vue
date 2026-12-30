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
      <UiTop
        ref="title"
        :title="text.title"
        :text="paused ? text.pausedLead : text.lead"
      />
      <p role="status">
        {{ status }}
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
      <div class="cols">
        <div class="rows">
          <template
            v-for="kind in PLAN_KINDS"
            :key="kind"
          >
            <UiRow
              v-if="!paused || planOf(kind)"
              :title="paused ? text.plans[kind].quiet : text.plans[kind].name"
              :text="paused ? null : book.ready[kind] || planOf(kind) ? text.plans[kind].text : text.notReady"
              :to="book.ready[kind] || planOf(kind) ? PLAN_PATHS[kind] : undefined"
              icon="notebook"
              :tint="kind === 'BIRTH' ? 'abricot' : 'lilas'"
            />
          </template>
          <UiRow
            :title="text.visits"
            :text="book.visits.next ? text.nextVisit.replace('{when}', formatMoment(Date.parse(book.visits.next.startsAt), book.visits.next.timezone)) : text.visitsText"
            to="/espace/rendez-vous/medicaux"
            icon="calendar-check"
            tint="sauge"
          />
        </div>
        <div class="stack">
          <p
            v-if="!paused"
            class="s"
          >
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
      </div>
    </div>
  </SpaceShell>
</template>

<style scoped>
.page { display: grid; gap: 1.25rem; }
.page > :deep(.top) { margin-bottom: 0; }
.cols { margin-top: 0; }
.stack { align-content: start; }
[role=status] { font-weight: 600; }
[role=status]:empty { display: none; }
.copies { margin: 0; padding: 0; list-style: none; }
</style>
