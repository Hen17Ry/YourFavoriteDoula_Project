<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t, te } = useI18n()
useSeoMeta({ title: () => `${t('doula.agenda.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error, refresh } = await useFetch('/api/doula/agenda')
const agenda = useKept(data, error)
type Row = typeof agenda.value.upcoming[number]
type Status = Row['status']
const when = (item: { startsAt: string }) => formatMoment(Date.parse(item.startsAt), agenda.value.timezone)
/** Rendez-vous et séances, dans l'ordre du temps. */
const upcoming = computed(() => [
  ...agenda.value.upcoming.map(row => ({ ...row, appointment: row as Row | null, session: null })),
  ...agenda.value.sessions.map(row => ({ ...row, appointment: null, session: row })),
].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)))

const open = ref<string | null>(null)
provide(openRowKey, open)
const statuses = { upcoming: useStatusOf(open), toMark: useStatusOf(open), past: useStatusOf(open), blocked: ref('') }
const mode = ref<'move' | 'cancel' | null>(null)
const { pending, problem, minutes, send } = useAuthRequest()
watch(open, () => {
  mode.value = null
  problem.value = null
})
const refusal = computed(() => te(`doula.agenda.refused.${problem.value}`) ? t(`doula.agenda.refused.${problem.value}`) : '')
async function finish(where: keyof typeof statuses, message: string) {
  await refresh()
  open.value = null
  await nextTick()
  statuses[where].value = message
}
async function act(url: string, body: Record<string, unknown>, where: keyof typeof statuses, message: string) {
  if (await send(`/api/doula/agenda/${url}`, body)) return finish(where, message)
  if (problem.value === 'expired') await refresh()
}
const mark = (row: Row, status: Status, where: 'toMark' | 'past') => act('mark', { id: row.id, status }, where, t(status === 'SCHEDULED' ? 'doula.agenda.restored' : 'doula.agenda.marked'))
const MARKS = [['COMPLETED', 'done'], ['NO_SHOW', 'absent'], ['CANCELLED', 'off']] as const
/** Encore à venir : seulement « remettre en prévu ». Déjà passé : ce qui s'est vraiment passé. */
const isFuture = (row: Row) => Date.parse(row.startsAt) > Date.parse(agenda.value.now)
</script>

<template>
  <SpaceShell home="/doula">
    <h1>{{ t('doula.agenda.title') }}</h1>
    <p class="zone">
      {{ t('doula.agenda.zone', { city: getZoneCity(agenda.timezone) }) }}
    </p>
    <div class="front">
      <div class="column">
        <AccountPanel
          v-if="agenda.toMark.length || statuses.toMark.value"
          :title="t('doula.agenda.toMark')"
          :status="statuses.toMark.value"
        >
          <div
            v-for="row in agenda.toMark"
            :key="row.id"
            class="ask"
            role="group"
            :aria-label="`${row.client.firstName}, ${when(row)}`"
          >
            <p><strong>{{ row.client.firstName }}</strong> <span class="when">{{ when(row) }}</span></p>
            <div class="marks">
              <button
                v-for="[status, key] in MARKS"
                :key="status"
                class="choice"
                type="button"
                :aria-disabled="pending"
                @click="mark(row, status, 'toMark')"
              >
                {{ t(`doula.agenda.${key}`) }}
              </button>
            </div>
          </div>
          <p
            v-if="agenda.toMark.length"
            class="help"
          >
            {{ t('doula.agenda.absentHelp') }} <ContentMark of="absenceRule" />
          </p>
          <AccountNotice
            v-if="!open"
            :problem="problem"
            :minutes="minutes"
          />
        </AccountPanel>
        <AccountPanel
          v-if="agenda.blocked.length || statuses.blocked.value"
          :title="t('doula.agenda.blocked')"
          :status="statuses.blocked.value"
        >
          <div
            v-for="client in agenda.blocked"
            :key="client.id"
            class="ask"
          >
            <p>{{ t('doula.agenda.blockedText', { name: client.firstName }) }}</p>
            <button
              class="btn"
              type="button"
              :aria-disabled="pending"
              @click="act('reopen', { id: client.id }, 'blocked', t('doula.agenda.reopened', { name: client.firstName }))"
            >
              {{ t('doula.agenda.reopen', { name: client.firstName }) }}
            </button>
          </div>
        </AccountPanel>
        <AccountPanel
          :title="t('doula.agenda.upcoming')"
          :status="statuses.upcoming.value"
        >
          <p
            v-if="!agenda.meetingUrl"
            class="notice"
          >
            {{ t('doula.agenda.noLink') }} <NuxtLink
              class="lien"
              to="/doula/disponibilites"
            >{{ t('space.hours') }}</NuxtLink>
          </p>
          <p
            v-if="!upcoming.length"
            class="empty"
          >
            {{ t('doula.agenda.noUpcoming') }}
          </p>
          <AccountRow
            v-for="item in upcoming"
            :key="item.id"
            :name="item.id"
            :label="when(item)"
            :action="t('doula.agenda.see')"
          >
            <template #value>
              <p v-if="item.appointment">
                {{ t('doula.agenda.client', { name: item.appointment.client.firstName }) }}
              </p>
              <template v-else>
                <p>{{ t('doula.agenda.session', { n: item.session!.position, group: item.session!.cohort.name }) }}</p>
                <p
                  v-if="item.status === 'CANCELLED'"
                  class="tag"
                >
                  {{ t('doula.agenda.sessionCancelled') }}
                </p>
              </template>
            </template>
            <template v-if="item.session">
              <p v-if="item.session.theme">
                {{ item.session.theme }}
              </p>
              <div class="actions">
                <a
                  v-if="item.session.meetingUrl && item.status === 'SCHEDULED'"
                  class="btn"
                  :href="item.session.meetingUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ t('doula.agenda.join') }}</a>
                <NuxtLink
                  class="lien"
                  :to="`/doula/groupes/${item.session.cohort.id}`"
                >{{ t('doula.agenda.seeGroup') }}</NuxtLink>
              </div>
            </template>
            <template v-else>
              <AgendaPicker
                v-if="mode === 'move'"
                :id="item.id"
                side="doula"
                :zone="agenda.timezone"
                @done="finish('upcoming', t('doula.agenda.moved'))"
                @stale="refresh()"
                @cancel="mode = null"
              >
                <p>{{ t('agenda.moveText') }}</p>
              </AgendaPicker>
              <form
                v-else-if="mode === 'cancel'"
                @submit.prevent="act('cancel', { id: item.id }, 'upcoming', t('doula.agenda.cancelled'))"
              >
                <p>{{ t('doula.agenda.cancelText') }}</p>
                <p
                  v-if="refusal"
                  class="notice"
                  role="alert"
                >
                  {{ refusal }}
                </p>
                <AccountNotice
                  v-else
                  :problem="problem"
                  :minutes="minutes"
                />
                <AccountActions
                  :label="t('doula.agenda.cancelSubmit')"
                  :pending="pending"
                  :back="t('agenda.keep')"
                  @cancel="mode = null"
                />
              </form>
              <template v-else>
                <p>{{ t('doula.agenda.joinSelf') }}</p>
                <div class="actions">
                  <a
                    v-if="agenda.meetingUrl"
                    class="btn"
                    :href="agenda.meetingUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ t('doula.agenda.join') }}</a>
                  <NuxtLink
                    class="lien"
                    :to="`/doula/messages/${item.appointment!.client.id}`"
                  >{{ t('doula.agenda.write') }}</NuxtLink>
                  <button
                    class="lien"
                    type="button"
                    @click="mode = 'move'"
                  >
                    {{ t('agenda.move') }}
                  </button>
                  <button
                    class="lien"
                    type="button"
                    @click="mode = 'cancel'"
                  >
                    {{ t('agenda.cancel') }}
                  </button>
                </div>
              </template>
            </template>
          </AccountRow>
        </AccountPanel>
      </div>
      <AccountPanel
        :title="t('doula.agenda.past')"
        :status="statuses.past.value"
      >
        <p
          v-if="!agenda.past.length"
          class="empty"
        >
          {{ t('doula.agenda.noPast') }}
        </p>
        <AccountRow
          v-for="row in agenda.past"
          :key="row.id"
          :name="row.id"
          :label="when(row)"
          :action="t('account.edit')"
        >
          <template #value>
            <p>{{ row.client.firstName }}</p>
            <p
              class="tag"
              :class="row.status"
            >
              {{ t(`doula.agenda.status.${row.status}`) }}
            </p>
          </template>
          <div class="marks">
            <button
              v-if="isFuture(row)"
              class="choice"
              type="button"
              :aria-disabled="pending"
              @click="mark(row, 'SCHEDULED', 'past')"
            >
              {{ t('doula.agenda.restore') }}
            </button>
            <template v-else>
              <button
                v-for="[status, key] in MARKS"
                :key="status"
                class="choice"
                type="button"
                :aria-pressed="row.status === status"
                :aria-disabled="pending"
                @click="mark(row, status, 'past')"
              >
                {{ t(`doula.agenda.${key}`) }}
              </button>
            </template>
          </div>
          <p
            v-if="refusal"
            class="notice"
            role="alert"
          >
            {{ refusal }}
          </p>
          <AccountNotice
            v-else
            :problem="problem"
            :minutes="minutes"
          />
        </AccountRow>
      </AccountPanel>
    </div>
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.zone { margin-top: .5rem; }
.front, .column { display: grid; gap: 1.5rem; align-items: start; }
.front { margin: 1.25rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
.empty { padding: 1rem 0 1.5rem; }
.notice { margin: .75rem 0; }
.ask:first-of-type { margin-top: .75rem; }
.ask { display: grid; gap: .625rem; padding: 1rem 0; border-top: 2px solid var(--rose-clair); }
.ask strong { display: block; font-size: 1.1875rem; font-weight: 600; }
.ask .btn { justify-self: start; }
.when { display: block; }
.when::first-letter { text-transform: uppercase; }
.marks { display: flex; flex-wrap: wrap; gap: .625rem; }
.choice { padding: 0 1.125rem; font: inherit; font-weight: 600; color: inherit; background: var(--craie); border: 2px solid var(--action); border-radius: 2px; cursor: pointer; }
.choice:hover { background: var(--rose-peche); }
.choice[aria-pressed='true'] { background: var(--action); color: var(--craie); }
.help { padding: .75rem 0; }
.tag { width: fit-content; margin-top: .25rem; padding: 0 .5rem; font-weight: 600; background: var(--beurre); }
.tag.COMPLETED { background: var(--sauge); }
.tag.CANCELLED { background: var(--rose-peche); }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.5rem; margin-top: 1rem; }
form { display: grid; gap: 1rem; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .front { margin-inline: 0; padding: 2rem; } .front, .column { gap: 2rem; } }
@media (min-width: 75rem) { .front { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); padding: 2.5rem; } .front, .column { gap: 2.5rem; } }
</style>
