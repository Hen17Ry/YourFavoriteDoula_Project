<script setup lang="ts">
import { formatDay, formatMoment, getZoneCity } from '#shared/utils/zones'

/** La fiche d'une mère : où elle en est, la prochaine séance, ce qu'elle partage, puis le résumé d'après séance. */
definePageMeta({ access: 'doula' })
const { t } = useI18n()
const route = useRoute()
const id = route.params.id as string
const isSessions = computed(() => route.query.onglet === 'seances')
const { data, error, refresh } = await useFetch('/api/doula/clients/detail', { query: { id }, key: `client-${id}` })
const client = useKept(data, error)
useSeoMeta({ title: () => `${t('doula.clients.title')} · ${t('home.title')}`, robots: 'noindex' })
const when = (date: string) => formatMoment(Date.parse(date), client.value.zone)
const now = computed(() => Date.parse(client.value.now))

const sessions = computed(() => client.value.cohort?.sessions ?? [])
/** Le prochain moment ensemble : rendez-vous seule, ou séance de groupe. */
const next = computed(() => [
  ...client.value.appointments.map(({ id, startsAt }) => ({ id, startsAt, title: t('doula.kinds.appointment') })),
  ...sessions.value.filter(({ endsAt }) => Date.parse(endsAt) > now.value).map(({ id, startsAt, position }) => ({ id, startsAt, title: t('admin.cohorts.session', { n: position }) })),
].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null)
const isSoon = computed(() => next.value && Date.parse(next.value.startsAt) - now.value < 3_600_000)

/** Où elle en est : seulement ce que la doula sait déjà. Ni date de grossesse, ni montant. */
const steps = computed(() => {
  const done = client.value.includedAppointments - client.value.remaining
  const held = sessions.value.filter(({ endsAt }) => Date.parse(endsAt) <= now.value).length
  const [n, total] = client.value.includedAppointments ? [done, client.value.includedAppointments] : [held, sessions.value.length]
  const isOver = total > 0 && n >= total
  return [
    { label: t('doula.path.call'), state: 'done' },
    { label: t('doula.path.offer'), state: 'done' },
    { label: total ? isOver ? t('doula.path.sessionsDone', { total }) : t(client.value.includedAppointments ? 'doula.path.appointment' : 'doula.path.session', { n: n + 1, total }) : t('doula.path.follow'), state: isOver ? 'done' : 'here' },
    { label: t('doula.path.end', { day: formatDay(Date.parse(client.value.endsAt), client.value.zone) }), state: isOver ? 'here' : 'next' },
  ]
})

// Le résumé part comme un message ordinaire, rattaché au rendez-vous. Elle le lit dans « Messages »
const toSum = computed(() => client.value.pause?.contact === false ? null : client.value.past.find(({ hasSummary, status }) => !hasSummary && status !== 'NO_SHOW') ?? null)
const { pending, problem, minutes, send } = useAuthRequest()
const summary = ref('')
async function post(sendId: string, text: string) {
  if (!toSum.value || !await send('/api/doula/messages', { id, sendId, text, appointmentId: toSum.value.id })) return false
  summary.value = t('doula.summary.sent', { name: client.value.firstName })
  await refresh()
  return true
}
</script>

<template>
  <SpaceShell home="/doula">
    <DoulaClientTop
      :id="id"
      :name="client.firstName"
      :current="isSessions ? 'sessions' : 'overview'"
    >
      <NuxtLink
        class="btn line"
        :to="`/doula/messages/${id}`"
      ><span
        class="icon icon-chat"
        aria-hidden="true"
      />{{ t('doula.agenda.write') }}</NuxtLink>
      <a
        v-if="isSoon && next"
        class="btn"
        :href="`/doula/appel/${next.id}`"
      ><span
        class="icon icon-camera"
        aria-hidden="true"
      />{{ t('doula.calls.join') }}</a>
      <template #steps>
        <DoulaPause
          v-if="client.pause"
          :pause="client.pause"
        />
        <ol
          v-else
          class="path"
          :aria-label="t('doula.path.title')"
        >
          <li
            v-for="step in steps"
            :key="step.label"
            :class="step.state"
            :aria-current="step.state === 'here' ? 'step' : undefined"
          >
            <span>{{ step.label }}</span>
          </li>
        </ol>
      </template>
    </DoulaClientTop>
    <div
      v-if="isSessions"
      class="cols"
    >
      <section aria-labelledby="planned">
        <h2 id="planned">
          {{ t('doula.agenda.upcoming') }}
        </h2>
        <p
          v-if="!client.appointments.length && !sessions.length"
          class="quiet"
        >
          {{ t('doula.clients.nothingPlanned') }}
        </p>
        <div class="rows">
          <UiRow
            v-for="item in client.appointments"
            :key="item.id"
            :title="when(item.startsAt)"
            :text="t('doula.kinds.appointment')"
            icon="calendar-check"
            tint="rose"
            to="/doula/agenda"
          />
          <UiRow
            v-for="item in sessions.filter(({ endsAt }) => Date.parse(endsAt) > now)"
            :key="item.position"
            :title="when(item.startsAt)"
            :text="t('admin.cohorts.session', { n: item.position })"
            icon="cohorts"
            :to="`/doula/groupes/${client.cohort!.id}`"
          />
        </div>
        <p
          v-if="client.includedAppointments"
          class="quiet"
        >
          {{ t('doula.clients.remaining', { n: client.remaining }, client.remaining) }}
        </p>
      </section>
      <section aria-labelledby="held">
        <h2 id="held">
          {{ t('doula.agenda.past') }}
        </h2>
        <p
          v-if="!client.past.length"
          class="quiet"
        >
          {{ t('doula.agenda.noPast') }}
        </p>
        <ul class="held">
          <li
            v-for="item in client.past"
            :key="item.id"
          >
            <span>{{ when(item.startsAt) }}</span>
            <span class="s">{{ t(`doula.agenda.status.${item.status}`) }}<template v-if="item.hasSummary">, {{ t('doula.summary.done') }}</template></span>
          </li>
        </ul>
      </section>
      <CallRecordings
        side="doula"
        :zone="client.zone"
        :client="id"
      />
    </div>
    <div
      v-else
      class="cols"
    >
      <div class="stack-l">
        <section aria-labelledby="next">
          <h2 id="next">
            {{ t('doula.clients.prepare') }}
          </h2>
          <div class="rows">
            <UiRow
              :title="next ? when(next.startsAt) : t('doula.clients.nothingPlanned')"
              :text="next?.title ?? (client.includedAppointments ? t('doula.clients.remaining', { n: client.remaining }, client.remaining) : null)"
              icon="calendar"
              tint="rose"
            />
            <UiRow
              v-if="client.shared"
              :title="t('doula.clients.shared')"
              :text="t('doula.clients.sharedCount', { n: client.shared }, client.shared)"
              icon="notebook"
              tint="abricot"
              :to="`/doula/carnet/${id}`"
            />
            <UiRow
              v-else
              :title="t('doula.clients.noShare')"
              :text="t('doula.clients.noShareText')"
              icon="notebook"
              tint="lilas"
            />
          </div>
        </section>
        <section aria-labelledby="about">
          <h2 id="about">
            {{ t('doula.clients.about') }}
          </h2>
          <dl>
            <div>
              <dt>{{ t('doula.clients.offer') }}</dt>
              <dd>{{ client.offer }}</dd>
            </div>
            <div v-if="client.cohort">
              <dt>{{ t('doula.clients.cohort') }}</dt>
              <dd>
                <NuxtLink
                  class="lien"
                  :to="`/doula/groupes/${client.cohort.id}`"
                >{{ client.cohort.name }}</NuxtLink>
              </dd>
            </div>
            <div>
              <dt>{{ t('doula.clients.zone') }}</dt>
              <dd>{{ getZoneCity(client.timezone) }}</dd>
            </div>
            <div>
              <dt>{{ t('doula.clients.until') }}</dt>
              <dd>{{ formatDay(Date.parse(client.endsAt), client.zone) }}</dd>
            </div>
          </dl>
        </section>
      </div>
      <section aria-labelledby="after">
        <h2 id="after">
          {{ t('doula.summary.title') }}
        </h2>
        <p
          class="said"
          role="status"
        >
          {{ summary }}
        </p>
        <p class="quiet">
          {{ toSum ? t('doula.summary.text', { name: client.firstName, when: when(toSum.startsAt) }) : t('doula.summary.none') }}
        </p>
        <MessageComposer
          v-if="toSum"
          :key="toSum.id"
          :draft-key="`resume:${toSum.id}`"
          :label="t('doula.summary.label')"
          :action="t('doula.summary.action')"
          :arrived="[]"
          :pending="pending"
          :problem="problem"
          :minutes="minutes"
          :post="post"
          :refusals="{ expired: t('doula.messages.closed') }"
        />
      </section>
    </div>
  </SpaceShell>
</template>

<style scoped>
.path { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .25rem; margin: 0 0 1.5rem; padding: 0; list-style: none; }
.facade .path li { max-width: none; padding-top: .625rem; font-size: .9375rem; line-height: 1.35; color: var(--gris); border-top: 6px solid var(--trait); }
.facade .path .done { border-color: var(--rose); }
.facade .path .here { color: var(--encre); font-weight: 600; border-color: var(--action); }
.cols { margin-top: 0; }
.quiet { margin: .375rem 0; color: var(--gris); }
.said:not(:empty) { width: fit-content; margin-top: .5rem; padding: .375rem .75rem; font-weight: 500; background: var(--sauge); border-radius: 10px; }
.composer { border-top: 0; }
dl { margin: .25rem 0 0; }
dl > div { display: grid; grid-template-columns: min(9rem, 36%) minmax(0, 1fr); align-items: baseline; gap: 0 1rem; padding: .625rem 0; }
dl > div + div { border-top: 1px solid var(--trait); }
dt { color: var(--gris); }
dd { margin: 0; overflow-wrap: anywhere; }
.held { margin: 0; padding: 0; list-style: none; }
.facade .held li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; max-width: none; padding: .75rem 0; }
.held li + li { border-top: 1px solid var(--trait); }
.held span::first-letter { text-transform: uppercase; }
/* Sur téléphone, seule l'étape en cours garde son nom à l'écran : les autres restent lues */
@media (max-width: 39.99rem) {
  .path { padding-bottom: 1.75rem; position: relative; }
  .path li:not(.here) { font-size: 0; }
  .path .here span { position: absolute; left: 0; white-space: nowrap; }
}
</style>
