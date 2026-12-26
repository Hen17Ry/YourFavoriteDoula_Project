<script setup lang="ts">
import { formatDate, formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('agenda.title')} · ${t('home.title')}`, robots: 'noindex' })
const paused = usePaused()
const { data, error, refresh } = await useFetch('/api/mother/agenda')
const agenda = useKept(data, error)
type Session = typeof agenda.value.sessions[number]
type Appointment = typeof agenda.value.appointments[number]
const zone = computed(() => agenda.value.timezone)
const now = useAgendaClock(() => agenda.value.now, () => [...agenda.value.sessions, ...agenda.value.appointments], refresh)
const isOver = ({ endsAt }: { endsAt: string }) => Date.parse(endsAt) <= now.value
const isOn = ({ startsAt, endsAt }: Session | Appointment) => Date.parse(startsAt) <= now.value && Date.parse(endsAt) > now.value
const nextSession = computed(() => agenda.value.sessions.find(session => session.status === 'SCHEDULED' && !isOver(session))?.id)
const upcoming = computed(() => agenda.value.appointments.filter(item => item.status === 'SCHEDULED' && !isOver(item)))
const past = computed(() => agenda.value.appointments.filter(item => item.status !== 'SCHEDULED' || isOver(item)).reverse())
const doula = computed(() => agenda.value.booking?.doula ?? agenda.value.sessions.at(-1)?.doula ?? '')
const isPaused = computed(() => agenda.value.booking?.state === 'suspended' || agenda.value.sessions.some(({ isSuspended }) => isSuspended))
const tag = (session: Session) => session.status === 'CANCELLED' ? t('agenda.sessionStates.cancelled') : isOver(session) ? t('agenda.sessionStates.past') : isOn(session) ? t('agenda.sessionStates.now') : session.moves ? t('agenda.sessionStates.moved') : undefined
const when = (item: Session | Appointment) => formatMoment(Date.parse(item.startsAt), zone.value)
const addToCalendar = ({ id, moves, startsAt, endsAt }: Session | Appointment) => downloadEvent({ id, moves, startsAt, endsAt, title: t('agenda.event'), description: t('agenda.eventText') })

/** Un seul formulaire ouvert à la fois. */
const open = ref<{ kind: 'book' | 'move' | 'cancel', id: string } | null>(null)
const status = ref('')
const { pending, problem, minutes, send } = useAuthRequest()
const isOpen = (kind: 'book' | 'move' | 'cancel', id = '') => open.value?.kind === kind && open.value.id === id
const heading = useTemplateRef('heading')
function show(kind: 'book' | 'move' | 'cancel', id = '') {
  problem.value = null
  status.value = ''
  open.value = { kind, id }
}
async function finish(message = '') {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
  heading.value?.focus()
}
async function cancel(id: string) {
  if (await send('/api/mother/agenda/cancel', { id })) return finish(t('agenda.cancelled'))
  if (problem.value === 'late' || problem.value === 'expired') await refresh()
}
</script>

<template>
  <SpaceShell
    home="/espace"
    night
  >
    <div class="top">
      <h1>{{ t('agenda.title') }}</h1>
      <ProgramLightSwitch />
    </div>
    <p
      v-if="agenda.hasCare"
      class="zone"
    >
      {{ t('agenda.zone', { city: getZoneCity(zone) }) }}
    </p>
    <p
      v-if="isPaused && !paused"
      class="notice"
    >
      {{ t('agenda.pause') }} <NuxtLink
        class="lien"
        to="/espace/achats"
      >{{ t('mother.see') }}</NuxtLink>
    </p>
    <p
      v-if="paused"
      class="zone"
    >
      {{ t(agenda.hasCare ? 'agenda.paused' : 'agenda.soloNone') }}
    </p>
    <div
      v-if="!agenda.hasCare && !paused"
      class="none"
    >
      <p>{{ t('agenda.none') }}</p>
      <NuxtLink
        class="btn"
        to="/reserver"
      >{{ t('agenda.noneAction') }}</NuxtLink>
    </div>
    <div
      v-else-if="agenda.hasCare"
      class="front"
      :class="{ two: agenda.sessions.length }"
    >
      <section
        v-if="agenda.sessions.length"
        class="window"
        aria-labelledby="sessions"
      >
        <h2 id="sessions">
          {{ t('agenda.sessions') }}
        </h2>
        <ol>
          <li
            v-for="session in agenda.sessions"
            :key="session.id + session.moves + session.status"
          >
            <AgendaMoment
              :starts-at="session.startsAt"
              :ends-at="session.endsAt"
              :zone="zone"
              :title="session.theme ?? t('agenda.session', { n: session.position })"
              :note="t('agenda.sessionWith', { n: session.position, doula: session.doula })"
              :tag="tag(session)"
              :lit="session.id === nextSession"
              :quiet="session.status === 'CANCELLED' || isOver(session)"
            >
              <p v-if="session.status === 'CANCELLED'">
                {{ t('agenda.cancelledText') }}
              </p>
              <a
                v-if="session.joinUrl"
                class="btn"
                :href="session.joinUrl"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="t('agenda.joinOf', { what: session.theme ?? t('agenda.session', { n: session.position }) })"
              >{{ t('agenda.join') }}</a>
              <p v-else-if="session.id === nextSession && !session.isSuspended">
                {{ t('agenda.joinSoon') }}
              </p>
              <button
                v-if="session.status === 'SCHEDULED' && !isOver(session)"
                class="lien"
                type="button"
                :aria-label="t('agenda.calendarOf', { when: when(session) })"
                @click="addToCalendar(session)"
              >
                {{ t('agenda.calendar') }}
              </button>
            </AgendaMoment>
          </li>
        </ol>
        <p class="kind">
          {{ t('agenda.missed') }}
        </p>
      </section>
      <section
        class="window"
        aria-labelledby="solo"
      >
        <h2
          id="solo"
          ref="heading"
          tabindex="-1"
        >
          {{ agenda.booking && doula ? t('agenda.solo', { doula }) : t('agenda.title') }}
        </h2>
        <p
          class="status"
          role="status"
        >
          {{ status }}
        </p>
        <p v-if="!agenda.booking">
          {{ t('agenda.noSolo') }}
        </p>
        <template v-else>
          <p v-if="!upcoming.length && !isOpen('book')">
            {{ t('agenda.soloNone') }}
          </p>
          <ul v-if="upcoming.length">
            <li
              v-for="item in upcoming"
              :key="item.id + item.moves"
            >
              <AgendaMoment
                :starts-at="item.startsAt"
                :ends-at="item.endsAt"
                :zone="zone"
                :title="t('agenda.with', { doula: item.doula })"
                :tag="isOn(item) ? t('agenda.sessionStates.now') : undefined"
                lit
              >
                <a
                  v-if="item.joinUrl"
                  class="btn"
                  :href="item.joinUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >{{ t('agenda.join') }}</a>
                <p v-else>
                  {{ t('agenda.joinSoon') }}
                </p>
                <div
                  v-if="!isOpen('move', item.id) && !isOpen('cancel', item.id)"
                  class="choices"
                >
                  <button
                    class="lien"
                    type="button"
                    :aria-label="t('agenda.calendarOf', { when: when(item) })"
                    @click="addToCalendar(item)"
                  >
                    {{ t('agenda.calendar') }}
                  </button>
                  <template v-if="item.canChange">
                    <button
                      v-if="!isPaused"
                      class="lien"
                      type="button"
                      :aria-label="`${t('agenda.move')} : ${when(item)}`"
                      @click="show('move', item.id)"
                    >
                      {{ t('agenda.move') }}
                    </button>
                    <button
                      class="lien"
                      type="button"
                      :aria-label="`${t('agenda.cancel')} : ${when(item)}`"
                      @click="show('cancel', item.id)"
                    >
                      {{ t('agenda.cancel') }}
                    </button>
                  </template>
                </div>
                <p v-if="!item.canChange && !isOn(item)">
                  {{ t('agenda.late') }} <NuxtLink
                    class="lien"
                    to="/espace/messages"
                  >{{ t('agenda.write') }}</NuxtLink>
                </p>
              </AgendaMoment>
              <AgendaPicker
                v-if="isOpen('move', item.id)"
                :id="item.id"
                class="picker"
                side="mother"
                :zone="zone"
                @done="finish(t('agenda.moved'))"
                @stale="refresh()"
                @cancel="open = null"
              >
                <h3>{{ t('agenda.moveTitle') }}</h3>
                <p>{{ t('agenda.moveText') }}</p>
              </AgendaPicker>
              <form
                v-if="isOpen('cancel', item.id)"
                class="picker"
                @submit.prevent="cancel(item.id)"
              >
                <p>{{ t('agenda.cancelText') }}</p>
                <p
                  v-if="problem === 'late' || problem === 'expired'"
                  class="notice"
                  role="alert"
                >
                  {{ t(`agenda.refused.${problem}`) }}
                </p>
                <AccountNotice
                  v-else
                  :problem="problem"
                  :minutes="minutes"
                />
                <AccountActions
                  :label="t('agenda.cancelSubmit')"
                  :pending="pending"
                  :back="t('agenda.keep')"
                  @cancel="open = null"
                />
              </form>
            </li>
          </ul>
          <template v-if="agenda.booking.state === 'absences'">
            <p class="left">
              {{ t('agenda.absences') }}
            </p>
            <NuxtLink
              class="btn"
              to="/espace/messages"
            >{{ t('agenda.write') }}</NuxtLink>
          </template>
          <template v-else-if="!isPaused">
            <p class="left">
              {{ t('agenda.left', { n: Math.max(0, agenda.booking.bookable), included: agenda.booking.included }, Math.max(0, agenda.booking.bookable)) }}
            </p>
            <AgendaPicker
              v-if="isOpen('book')"
              class="picker"
              side="mother"
              :zone="zone"
              @done="finish(t('agenda.booked'))"
              @stale="refresh()"
              @cancel="open = null"
            >
              <h3>{{ t('agenda.bookTitle') }}</h3>
              <p>{{ t('agenda.bookText', { doula, day: formatDate(Date.parse(agenda.booking.endsAt), zone) }) }}</p>
            </AgendaPicker>
            <button
              v-else-if="agenda.booking.state === 'open' && !open"
              class="btn"
              type="button"
              @click="show('book')"
            >
              {{ t('agenda.book') }}
            </button>
          </template>
          <p
            v-if="!paused"
            class="rule"
          >
            {{ t('agenda.rule', { n: agenda.booking.limit }, agenda.booking.limit) }}
          </p>
          <template v-if="past.length">
            <h3>{{ t('agenda.past') }}</h3>
            <ul class="past">
              <li
                v-for="item in past"
                :key="item.id"
              >
                <span>{{ when(item) }}</span> <span>{{ t(`agenda.states.${item.status}`) }}</span>
              </li>
            </ul>
          </template>
        </template>
      </section>
    </div>
  </SpaceShell>
</template>

<style scoped>
.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; }
h1 { font-size: 2rem; }
.zone { margin-top: .5rem; }
.notice { margin: 1rem 0 0; }
.none { display: grid; gap: 1.25rem; justify-items: start; margin-top: 1rem; font-size: 1.125rem; }
.front { display: grid; gap: 1.5rem; align-items: start; margin: 1.25rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
.window { min-width: 0; padding: 1.5rem 1.25rem 1.25rem; background: linear-gradient(var(--aube), var(--craie) 9rem); border-bottom: 12px solid var(--rose); }
h2 { font-size: 1.5rem; outline: none; }
h3 { margin-top: 1.5rem; font-size: 1.1875rem; font-weight: 600; }
.picker h3 { margin-top: 0; }
.status:not(:empty) { width: fit-content; margin-top: .75rem; padding: .25rem .625rem; background: var(--sauge); font-weight: 600; }
ol, ul { margin: .5rem 0 0; padding: 0; list-style: none; }
li + li { border-top: 2px solid var(--rose-clair); }
.window > p { margin-top: .75rem; }
.kind, .rule { padding-top: .75rem; border-top: 2px solid var(--rose-clair); }
.left { font-weight: 600; }
.window .btn { margin-top: .75rem; }
.window > .btn { width: 100%; max-width: 24rem; margin-bottom: 1.5rem; }
.choices { display: flex; flex-wrap: wrap; gap: 0 1.25rem; }
.picker { display: grid; gap: 1rem; margin-top: .5rem; padding: 1rem 0 1.5rem; border-top: 2px solid var(--rose-clair); }
.picker .notice { margin: 0; }
.past li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; padding: .625rem 0; }
.past span:first-child::first-letter { text-transform: uppercase; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .front { margin-inline: 0; padding: 2rem; gap: 2rem; } .window { padding: 2rem 2rem 1.5rem; } h2 { font-size: 1.75rem; } }
@media (min-width: 75rem) { .two { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2.5rem; gap: 2.5rem; } }
</style>
