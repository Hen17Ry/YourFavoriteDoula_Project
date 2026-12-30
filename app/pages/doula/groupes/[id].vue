<script setup lang="ts">
import { formatDay, formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
const id = useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/doula/cohorts/detail', { query: { id } })
const cohort = useKept(data, error)
useSeoMeta({ title: () => `${cohort.value.name} · ${t('home.title')}`, robots: 'noindex' })
const now = Date.now()
/** Un seul bouton : la prochaine séance. Les autres disent seulement où elles en sont. */
const next = computed(() => cohort.value.sessions.find(({ status, endsAt }) => status === 'SCHEDULED' && Date.parse(endsAt) > now)?.id)
const status = ref('')
async function changed(message: string) {
  await refresh()
  status.value = message
}
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop
      :title="cohort.name"
      :text="t('doula.clients.enrolled', { n: cohort.clients.length, max: cohort.capacity })"
      :back="{ to: '/doula/groupes', label: t('doula.clients.cohorts') }"
    />
    <div class="cols">
      <section>
        <h2>{{ t('doula.clients.sessions') }}</h2>
        <p
          class="status"
          role="status"
        >
          {{ status }}
        </p>
        <ol>
          <li
            v-for="session in cohort.sessions"
            :key="session.id"
          >
            <strong>{{ t('admin.cohorts.session', { n: session.position }) }}</strong>
            <span>{{ formatMoment(Date.parse(session.startsAt), cohort.zone) }}<em v-if="session.status === 'CANCELLED'">{{ t('doula.session.off') }}</em><em
              v-else-if="Date.parse(session.endsAt) <= now"
              class="past"
            >{{ t('doula.session.over') }}</em></span>
            <a
              v-if="session.meetingUrl && session.id === next"
              class="btn small"
              :href="session.meetingUrl"
              target="_blank"
              rel="noopener noreferrer"
              :aria-label="`${t('doula.calls.join')} : ${t('admin.cohorts.session', { n: session.position })}`"
            >{{ t('doula.calls.join') }}</a>
            <AgendaSession
              v-if="Date.parse(session.startsAt) > now || session.status === 'CANCELLED'"
              :key="session.startsAt + session.status"
              class="edit"
              :session="session"
              :zone="cohort.zone"
              side="doula"
              @done="changed"
            />
          </li>
        </ol>
      </section>
      <div class="stack-l">
        <section>
          <h2>{{ t('doula.clients.inGroup') }}</h2>
          <p
            v-if="!cohort.clients.length"
            class="quiet"
          >
            {{ t('doula.clients.nobody') }}
          </p>
          <div class="rows">
            <UiRow
              v-for="client in cohort.clients"
              :key="client.id"
              :title="client.firstName"
              :text="client.isPaused ? t('doula.clients.paused') : null"
              :initial="client.firstName"
              tint="rose"
              :to="`/doula/mamans/${client.id}`"
            />
          </div>
        </section>
        <section>
          <h2>{{ t('space.steps') }}</h2>
          <p class="quiet">
            {{ t('program.private') }}
          </p>
          <div class="rows">
            <UiRow
              v-for="item in cohort.modules"
              :key="item.slug"
              :title="item.title"
              :text="t(item.isOpen ? 'program.openForGroup' : 'program.opens', { day: formatDay(Date.parse(item.opensAt), cohort.zone) })"
              :to="`/doula/programme/${item.slug}`"
            />
          </div>
        </section>
      </div>
    </div>
  </SpaceShell>
</template>

<style scoped>
.cols { margin-top: 0; }
ol { margin: .25rem 0 0; padding: 0; list-style: none; }
.facade ol li { display: grid; gap: .125rem 1rem; max-width: none; padding: .875rem 0; }
ol li + li { border-top: 1px solid var(--trait); }
strong { font-weight: 600; }
li > span::first-letter { text-transform: uppercase; }
ol .btn { width: fit-content; }
.past { background: var(--trait); }
em { display: inline-block; margin-left: .75rem; padding: 0 .625rem; font-style: normal; font-size: .875rem; font-weight: 600; background: var(--beurre); border-radius: 8px; }
.status:not(:empty) { width: fit-content; margin: .5rem 0; padding: .375rem .75rem; background: var(--sauge); border-radius: 10px; font-weight: 500; }
.quiet { margin-top: .375rem; color: var(--gris); }
@media (min-width: 48rem) { .facade ol li { grid-template-columns: 6rem minmax(0, 1fr) auto; align-items: center; } ol .edit { grid-column: 2 / -1; } }
</style>
