<script setup lang="ts">
import type { RoomView } from '~/composables/useRoomPage'
import { ASK_SECONDS, RECORDING_VERSION } from '#shared/utils/rooms'

/** Le voyant, toujours visible, et la question posée à la mère. Le service vidéo confirme : le voyant ne s'éteint pas trop tôt. */
const { id, recording, isRecorded, side, doula } = defineProps<{ id: string, recording: RoomView['recording'], isRecorded: boolean, side: 'mother' | 'doula', doula: string }>()
const emit = defineEmits<{ changed: [] }>()
const { t, tm } = useI18n()
const { pending, problem, send } = useAuthRequest()
const isRunning = computed(() => recording?.state === 'running')
const isAsked = computed(() => side === 'mother' && recording?.state === 'asked')
/** Ce qui vient d'échouer : la question est fermée, et l'appel continue. */
const outcome = ref<'expired' | 'down' | null>(null)
const points = computed(() => (tm('room.recording.consent.points') as string[]).map((_, i) => t(`room.recording.consent.points[${i}]`, { name: doula, days: recording?.days ?? 0 }, recording?.days ?? 0)))

const sheet = useTemplateRef('sheet')
let opener: Element | null = null
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => recording?.state, async (state) => {
  clearTimeout(timer)
  // Sans réponse, la demande disparaît seule, des deux côtés
  if (state === 'asked') timer = setTimeout(() => emit('changed'), (ASK_SECONDS + 1) * 1000)
  if (!isAsked.value) return
  outcome.value = null
  opener = document.activeElement
  await nextTick()
  sheet.value?.focus()
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(timer))

async function act(action: 'accept' | 'refuse' | 'stop') {
  const isDone = await send(`/api/${side}/room/recording`, { id, action, ...action === 'accept' ? { version: RECORDING_VERSION } : {} })
  if (action === 'accept' && !isDone && problem.value?.startsWith('recording-')) outcome.value = problem.value === 'recording-down' ? 'down' : 'expired'
  if (isDone || outcome.value) {
    emit('changed')
    if (action !== 'stop') (opener as HTMLElement | null)?.focus?.()
  }
}
/** Le clavier reste dans la question tant qu'elle est posée. */
function hold(event: KeyboardEvent) {
  const buttons = [...sheet.value!.querySelectorAll('button')], edge = event.shiftKey ? buttons[0] : buttons.at(-1)
  if (document.activeElement !== edge && document.activeElement !== sheet.value) return
  event.preventDefault()
  buttons.at(event.shiftKey ? -1 : 0)!.focus()
}
</script>

<template>
  <div
    class="rec"
    role="status"
  >
    <template v-if="isRunning || isRecorded">
      <p class="on">
        <span aria-hidden="true" />{{ t(isRunning ? 'room.recording.on' : 'room.recording.stopping') }}
      </p>
      <button
        v-if="isRunning"
        type="button"
        :aria-disabled="pending"
        @click="act('stop')"
      >
        {{ t('room.recording.stop') }}
      </button>
      <p v-if="problem && !isAsked">
        {{ t('room.recording.stopFailed') }}
      </p>
    </template>
    <p v-else-if="outcome">
      {{ t(`room.recording.consent.${outcome}`) }}
    </p>
    <p v-else>
      {{ t('room.live.notRecorded') }}
    </p>
  </div>
  <div
    v-if="isAsked"
    class="veil"
  >
    <div
      ref="sheet"
      class="sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-title"
      tabindex="-1"
      @keydown.tab="hold"
    >
      <h2 id="consent-title">
        {{ t('room.recording.consent.title') }}
      </h2>
      <p>{{ t('room.recording.consent.who', { name: doula }) }}</p>
      <ul>
        <li
          v-for="point in points"
          :key="point"
        >
          {{ point }}
        </li>
      </ul>
      <p>{{ t('room.recording.consent.no') }}</p>
      <p
        v-if="problem"
        class="notice"
        role="alert"
      >
        {{ t('room.recording.consent.failed') }}
      </p>
      <div class="choice">
        <button
          class="btn line"
          type="button"
          :aria-disabled="pending"
          @click="act('refuse')"
        >
          {{ t('room.recording.consent.refuse') }}
        </button>
        <button
          class="btn line"
          type="button"
          :aria-disabled="pending"
          @click="act('accept')"
        >
          {{ t('room.recording.consent.accept') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rec { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: .25rem .75rem; font-size: .9375rem; text-align: right; }
.on { display: flex; align-items: center; gap: .5rem; font-weight: 600; }
.on span { flex: none; width: .75rem; height: .75rem; border-radius: 50%; background: #f4849d; box-shadow: 0 0 0 3px rgb(244 132 157 / .3); }
.rec button { min-height: 2.75rem; padding: 0 .875rem; border: 0; border-radius: 12px; background: #fff; color: #3a2e4a; font: inherit; font-weight: 600; cursor: pointer; }
.veil { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; overflow-y: auto; padding: 1rem; background: rgb(31 24 42 / .6); }
.sheet { display: grid; gap: .75rem; width: min(100%, 30rem); padding: 1.5rem; border-radius: 24px; background: var(--craie); color: var(--encre); --focus: var(--encre); }
.sheet:focus { outline: none; }
ul { display: grid; gap: .5rem; padding-left: 1.125rem; list-style: disc; }
.choice { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: .75rem; margin-top: .5rem; }
@media (max-width: 47.99rem) { .rec { order: 1; flex: 1 0 100%; justify-content: space-between; font-size: .8125rem; text-align: left; } }
</style>
