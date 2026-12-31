<script setup lang="ts">
import text from '~~/i18n/pages/appel.fr.json'
import { formatLength, getRoomTimes } from '#shared/utils/rooms'
import { formatMoment, formatTime } from '#shared/utils/zones'
import type { RoomView } from '~/composables/useRoomPage'

/** La salle d'appel, de l'essai de la caméra à la suite. Toute sortie passe par une vraie page : la caméra n'est permise qu'ici. */
const { side, id } = defineProps<{ side: 'mother' | 'doula', id: string }>()
const { t, mergeLocaleMessage } = useI18n()
mergeLocaleMessage('fr', text)
useSeoMeta({ title: () => `${t('room.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error, refresh } = await useFetch<RoomView>(`/api/${side}/room`, { query: { id }, key: `room-${id}` })
const view = useKept(data, error)
const now = useRoomClock(view, refresh)
const isDoula = side === 'doula', home = isDoula ? '/doula' : '/espace', isGroup = view.value.kind === 'session'
const call = useCall({ side, id, isGroup, onQuestions: () => void refresh() })
const { phase } = call

/** Mes questions ou l'enregistrement changent : l'autre relit la page, sans que rien ne passe par la salle. */
async function changed() {
  await refresh()
  if (!isGroup || !isDoula) call.tellOthers()
}
const name = computed(() => isDoula ? isGroup ? t('room.live.me').toLowerCase() : view.value.guests[0] ?? '' : view.value.doula)
const title = computed(() => isDoula && isGroup ? t('room.group', { n: view.value.guests.length }, view.value.guests.length) : t(`room.with.${view.value.kind}`, { name: name.value }))
const when = computed(() => t('room.when', { when: formatMoment(Date.parse(view.value.startsAt), view.value.timezone), length: formatLength((Date.parse(view.value.endsAt) - Date.parse(view.value.startsAt)) / 60_000) }))
/** Fermée, annulée, par téléphone : rien à essayer. */
const closed = computed(() => view.value.state === 'cancelled' || view.value.state === 'phone' || (view.value.state === 'over' && phase.value === 'lobby') ? view.value.state : null)
const isDown = computed(() => phase.value === 'down' || (!view.value.isReady && !closed.value && view.value.state === 'open'))
const isOver = computed(() => phase.value === 'left' || phase.value === 'ended')
const hasEnded = ref(false)

const heading = useTemplateRef('heading')
watch(phase, async (next, previous) => {
  if (next === 'left' || next === 'ended') await refresh()
  if (next === 'live' || (next === 'joining' && previous === 'lobby')) return
  await nextTick()
  heading.value?.focus()
})
const canReturn = computed(() => view.value.state === 'open' && !hasEnded.value)
const { send } = useAuthRequest()
/** Elle sort d'abord : sinon son navigateur prend la fermeture pour une coupure, et rouvre la salle. Refusé : la salle reste ouverte, et le dit. */
async function end() {
  hasEnded.value = true
  call.leave()
  hasEnded.value = await send('/api/doula/room/end', { id }) !== null
}
function comeBack() {
  hasEnded.value = false
  call.reset()
}
const writeTo = computed(() => isDoula ? view.value.kind === 'appointment' ? view.value.after!.replace('/mamans/', '/messages/') : null : '/espace/messages')
</script>

<template>
  <div class="espace">
    <CallStage
      v-if="phase === 'live'"
      :id="id"
      :call="call"
      :view="view"
      :side="side"
      :now="now"
      @changed="changed"
      @left="call.leave()"
      @ended="end"
    />
    <main
      v-else
      id="contenu"
      class="calm-room"
    >
      <nav :aria-label="t('space.nav')">
        <a
          class="lien"
          :href="home"
        ><span
          class="icon icon-back"
          aria-hidden="true"
        />{{ t('room.back') }}</a>
        <a
          class="lien"
          href="/signes-alerte"
        >{{ t('room.urgent') }}</a>
      </nav>

      <template v-if="isOver">
        <h1
          ref="heading"
          tabindex="-1"
          class="out-line"
        >
          {{ isDoula ? t(hasEnded || phase === 'ended' ? 'room.after.doula.ended' : 'room.after.doula.title') : t(phase === 'ended' ? 'room.after.endedTitle' : 'room.after.mother.title') }}
        </h1>
        <p>{{ t(`room.after.${side}.${view.kind}`, { name: view.doula }) }}</p>
        <p v-if="view.recording?.isMade || view.recording?.state === 'running'">
          {{ t(`room.recording.after.${side}`) }}
        </p>
        <div class="actions">
          <template v-if="isDoula">
            <a
              class="btn"
              :href="view.after!"
            >{{ t(`room.after.doula.${view.kind}Action`) }}</a>
            <a
              v-if="writeTo"
              class="btn line"
              :href="writeTo"
            >{{ t('room.after.doula.write') }}</a>
          </template>
          <a
            v-else
            class="btn"
            :href="view.kind === 'call' ? '/espace' : '/espace/rendez-vous'"
          >{{ t(view.kind === 'call' ? 'room.after.mother.home' : 'room.after.mother.agenda') }}</a>
          <button
            v-if="canReturn"
            class="lien"
            type="button"
            @click="comeBack"
          >
            {{ t(`room.after.${side}.come`) }}
          </button>
        </div>
      </template>

      <template v-else-if="phase === 'removed' || phase === 'elsewhere' || phase === 'failed'">
        <h1
          ref="heading"
          tabindex="-1"
          class="out-line"
        >
          {{ t(`room.after.${phase}Title`) }}
        </h1>
        <p>{{ t(phase === 'removed' && view.kind === 'call' ? 'room.after.removedCall' : `room.after.${phase}Text`) }}</p>
        <div class="actions">
          <a
            v-if="phase === 'removed'"
            class="btn"
            :href="view.kind === 'call' ? '/espace' : '/espace/messages'"
          >{{ t(view.kind === 'call' ? 'room.after.mother.home' : 'room.after.removedAction') }}</a>
          <button
            v-else
            class="btn"
            type="button"
            @click="call.reset()"
          >
            {{ t(phase === 'elsewhere' ? 'room.after.elsewhereAction' : 'room.off.retry') }}
          </button>
          <a
            v-if="phase === 'failed' && view.backupUrl"
            class="btn line"
            :href="view.backupUrl"
            target="_blank"
            rel="noopener noreferrer"
          >{{ t('room.off.backupAction') }}</a>
        </div>
      </template>

      <template v-else-if="isDown">
        <h1
          ref="heading"
          tabindex="-1"
          class="out-line"
        >
          {{ t('room.off.title') }}
        </h1>
        <p>{{ t('room.off.text') }}</p>
        <p v-if="phase === 'down'">
          {{ t('room.off.none') }}
        </p>
        <p v-if="view.backupUrl">
          {{ t('room.off.backup') }}
        </p>
        <div class="actions">
          <a
            v-if="view.backupUrl"
            class="btn"
            :href="view.backupUrl"
            target="_blank"
            rel="noopener noreferrer"
          >{{ t('room.off.backupAction') }}</a>
          <a
            v-if="!isDoula && view.kind !== 'call'"
            class="btn line"
            href="/espace/messages"
          >{{ t('room.off.message') }}</a>
          <button
            v-if="phase === 'down'"
            class="lien"
            type="button"
            @click="call.reset()"
          >
            {{ t('room.waiting.stop') }}
          </button>
        </div>
      </template>

      <template v-else-if="phase === 'waiting' || phase === 'joining'">
        <div
          class="wait"
          role="status"
        >
          <h1
            ref="heading"
            tabindex="-1"
            class="out-line"
          >
            {{ t(phase === 'joining' ? 'room.joining' : 'room.waiting.title') }}
          </h1>
          <template v-if="phase === 'waiting'">
            <p>{{ t('room.waiting.text', { name: view.doula }) }}</p>
            <p>{{ t(call.preview.value ? 'room.waiting.camera' : 'room.waiting.plain') }}</p>
          </template>
        </div>
        <button
          class="btn line"
          type="button"
          @click="call.reset()"
        >
          {{ t('room.waiting.stop') }}
        </button>
        <CallQuestions
          v-if="!isDoula && phase === 'waiting'"
          :id="id"
          class="apart"
          :questions="view.questions"
          :accepted="view.accepted"
          @changed="changed"
        />
      </template>

      <template v-else>
        <h1
          ref="heading"
          tabindex="-1"
          class="out-line"
        >
          {{ title }}
        </h1>
        <p class="when">
          {{ when }}
        </p>
        <template v-if="closed">
          <h2>{{ t(`room.${closed}.title`) }}</h2>
          <p>{{ closed === 'phone' ? t(`room.phone.${side}`, { name: view.doula }) : t(`room.${closed}.text`) }}</p>
          <a
            class="btn"
            :href="isDoula ? view.after! : '/espace/rendez-vous'"
          >{{ t(isDoula ? `room.after.doula.${view.kind}Action` : 'room.after.mother.agenda') }}</a>
        </template>
        <div
          v-else
          class="two"
        >
          <div class="stack">
            <p
              v-if="view.state === 'early'"
              class="notice"
            >
              {{ t('room.early', { time: formatTime(getRoomTimes(view).opensAt, view.timezone) }) }}
            </p>
            <CallLobby
              :call="call"
              :is-group="isGroup"
              :is-open="view.state === 'open'"
              :opens-at="formatTime(getRoomTimes(view).opensAt, view.timezone)"
            />
          </div>
          <CallQuestions
            v-if="!isDoula"
            :id="id"
            :questions="view.questions"
            :accepted="view.accepted"
            @changed="changed"
          />
          <CallShared
            v-else
            :questions="view.shared"
            :is-group="isGroup"
          />
        </div>
      </template>
    </main>
  </div>
</template>

<style src="~/assets/css/espaces-icones.css"></style>

<style scoped>
.calm-room { display: grid; align-content: start; justify-items: start; gap: .875rem; max-width: 66rem; min-height: 100dvh; margin: 0 auto; padding: 1rem var(--marge) 3rem; }
.calm-room > * { min-width: 0; max-width: 100%; }
nav { display: flex; justify-content: space-between; gap: 1rem; width: 100%; padding-bottom: .75rem; }
.when { color: var(--gris); }
.when::first-letter { text-transform: uppercase; }
.two { display: grid; gap: 2.25rem; width: 100%; margin-top: .75rem; }
.two > * { min-width: 0; }
.wait { display: grid; gap: .625rem; width: 100%; padding: 1.5rem; border-radius: 24px; background: var(--brume); }
.apart { width: min(100%, 35rem); margin-top: 1.25rem; }
@media (min-width: 64rem) { .two { grid-template-columns: minmax(0, 1.4fr) minmax(18rem, 1fr); gap: 3.5rem; } }
</style>
