<script setup lang="ts">
import type { Call } from '~/composables/useCall'
import type { RoomView } from '~/composables/useRoomPage'
import { formatLength } from '#shared/utils/rooms'
import { formatTime } from '#shared/utils/zones'

/** Pendant l'appel. Référence : « Appel vidéo » dans docs/maquette-espaces.html. */
const { call, view, side, id, now } = defineProps<{ call: Call, view: RoomView, side: 'mother' | 'doula', id: string, now: number }>()
const emit = defineEmits<{ changed: [], left: [], ended: [] }>()
const { t } = useI18n()
const isGroup = computed(() => view.kind === 'session')
const people = call.people
const me = computed(() => people.value.find(({ isMe }) => isMe))
const others = computed(() => people.value.filter(({ isMe }) => !isMe))
const sharing = computed(() => people.value.find(({ screen, isMe }) => screen && !isMe))
const title = computed(() => side === 'doula' && isGroup.value ? t('room.live.group') : t(`room.with.${view.kind}`, { name: side === 'mother' ? view.doula : view.guests[0] ?? '' }))
const elapsed = computed(() => {
  const start = Date.parse(view.startsAt)
  return now < start ? t('room.live.startsAt', { time: formatTime(start, view.timezone) }) : t('room.live.elapsed', { n: Math.floor((now - start) / 60_000), length: formatLength((Date.parse(view.endsAt) - start) / 60_000) })
})

type Panel = 'questions' | 'chat' | 'people'
const panels = computed<Panel[]>(() => ['questions', 'chat', ...side === 'doula' && isGroup.value ? ['people' as const] : []])
const NAMES = { questions: 'questions', chat: 'write', people: 'people' } as const
const panel = ref<Panel>(side === 'doula' && view.kind === 'session' ? 'people' : 'questions')
/** Sur téléphone, le panneau s'ouvre par-dessus l'image. Sur ordinateur, il est toujours là. */
const isOpen = ref(false)
const aside = useTemplateRef('aside')
let opener: HTMLElement | null = null
async function show(next: Panel, event?: Event) {
  if (isOpen.value && panel.value === next) return close()
  opener = event?.currentTarget as HTMLElement | null ?? null
  panel.value = next
  isOpen.value = true
  await nextTick()
  aside.value?.focus()
}
function close() {
  isOpen.value = false
  opener?.focus()
}
/** Un message arrivé pendant que la discussion n'est pas à l'écran. */
const isChatSeen = computed(() => panel.value === 'chat' && (isOpen.value || isWide.value))
const isWide = ref(true)
let media: MediaQueryList | undefined
const readWidth = () => isWide.value = media!.matches
onMounted(() => {
  media = matchMedia('(min-width: 64rem)')
  readWidth()
  media.addEventListener('change', readWidth)
})
onBeforeUnmount(() => media?.removeEventListener('change', readWidth))

const isQuitting = ref(false)
const quit = useTemplateRef('quit')
async function askQuit() {
  if (side === 'mother') return emit('left')
  isQuitting.value = true
  await nextTick()
  quit.value?.querySelector('button')?.focus()
}
</script>

<template>
  <div
    class="call"
    :class="{ group: isGroup, open: isOpen }"
  >
    <header>
      <div>
        <h1>{{ title }}</h1>
        <p>{{ elapsed }}</p>
      </div>
      <CallRecording
        :id="id"
        :recording="view.recording"
        :is-recorded="call.isRecorded.value"
        :side="side"
        :doula="view.doula"
        @changed="emit('changed')"
      />
      <button
        class="round side"
        type="button"
        :aria-expanded="isOpen && panel !== 'chat'"
        aria-controls="call-panel"
        @click="show(side === 'doula' && isGroup ? 'people' : 'questions', $event)"
      >
        <span
          class="icon"
          :class="side === 'doula' && isGroup ? 'icon-clients' : 'icon-help'"
          aria-hidden="true"
        />{{ t(side === 'doula' && isGroup ? 'room.live.people' : 'room.live.questions') }}
      </button>
    </header>

    <div class="scene">
      <div
        class="cam"
        :aria-label="t('room.live.stage')"
        role="group"
      >
        <div
          class="bands"
          role="status"
        >
          <p v-if="call.isReconnecting.value">
            {{ t('room.live.reconnecting') }}
          </p>
          <p v-else-if="call.isWeak.value && !call.isAudioOnly.value">
            {{ t('room.live.weak') }} <button
              class="lien"
              type="button"
              @click="call.setAudioOnly(true)"
            >
              {{ t('room.live.weakAction') }}
            </button>
          </p>
          <p v-if="call.needsSound.value">
            {{ t('room.live.sound') }} <button
              class="lien"
              type="button"
              @click="call.playSound()"
            >
              {{ t('room.live.soundAction') }}
            </button>
          </p>
          <p v-if="call.trouble.value">
            {{ t(`room.live.trouble.${call.trouble.value}`) }}
          </p>
        </div>
        <div
          v-if="sharing"
          class="screen"
        >
          <CallTrack
            :track="sharing.screen!"
            fit="contain"
          />
          <p class="cache">
            {{ t('room.live.screen', { name: sharing.name }) }}
          </p>
        </div>
        <p
          v-if="!others.length && !call.isReconnecting.value"
          class="alone"
        >
          {{ t(`room.live.alone.${side}`, { name: view.doula }) }}
        </p>
        <div
          v-if="isGroup"
          class="grid"
          :class="{ strip: sharing, few: people.length < 5 }"
          tabindex="0"
          role="group"
          :aria-label="t('room.live.everyone')"
          :style="{ '--n': people.length }"
        >
          <CallTile
            v-for="person in [...others, ...me ? [me] : []]"
            :key="person.identity"
            :person="person"
          />
        </div>
        <template v-else>
          <CallTile
            v-for="person in sharing ? [] : others"
            :key="person.identity"
            class="big"
            :person="person"
          />
          <CallTile
            v-if="me"
            class="mine"
            :person="me"
            small
          />
        </template>
      </div>

      <aside
        id="call-panel"
        ref="aside"
        tabindex="-1"
        :aria-label="t(`room.live.${NAMES[panel]}`)"
        @keydown.esc="close"
      >
        <div class="tabs">
          <button
            v-for="name in panels"
            :key="name"
            type="button"
            :aria-pressed="panel === name"
            @click="panel = name"
          >
            {{ t(`room.live.${NAMES[name]}`) }}
          </button>
          <button
            class="shut"
            type="button"
            :aria-label="t('room.live.close')"
            @click="close"
          >
            <span
              class="icon icon-remove"
              aria-hidden="true"
            />
          </button>
        </div>
        <div class="body">
          <CallChat
            v-if="panel === 'chat' && isChatSeen"
            :call="call"
          />
          <CallPeople
            v-else-if="panel === 'people'"
            :id="id"
            :people="people"
            :out="view.out"
            @changed="emit('changed')"
          />
          <CallQuestions
            v-else-if="side === 'mother'"
            :id="id"
            :questions="view.questions"
            :accepted="view.accepted"
            is-live
            @changed="emit('changed')"
          />
          <CallShared
            v-else
            :questions="view.shared"
            :is-group="isGroup"
          />
          <CallAsk
            v-if="side === 'doula' && view.recording && panel === 'questions'"
            :id="id"
            :recording="view.recording"
            @changed="emit('changed')"
          />
          <a
            class="lien s"
            href="/signes-alerte"
            target="_blank"
          >{{ t('room.urgent') }}</a>
        </div>
      </aside>
    </div>

    <footer
      class="controls"
      role="group"
      :aria-label="t('room.live.controls')"
    >
      <button
        type="button"
        :aria-pressed="call.isMicOn.value"
        @click="call.setMic(!call.isMicOn.value)"
      >
        <span
          class="icon"
          :class="call.isMicOn.value ? 'icon-mic' : 'icon-mic-off'"
          aria-hidden="true"
        />{{ t('room.live.mic') }}
      </button>
      <button
        type="button"
        :aria-pressed="call.isCameraOn.value"
        @click="call.setCamera(!call.isCameraOn.value)"
      >
        <span
          class="icon"
          :class="call.isCameraOn.value ? 'icon-camera' : 'icon-camera-off'"
          aria-hidden="true"
        />{{ t('room.live.camera') }}
      </button>
      <button
        type="button"
        class="plain"
        aria-controls="call-panel"
        @click="show('chat', $event)"
      >
        <span
          class="icon icon-chat"
          aria-hidden="true"
        />{{ t('room.live.write') }}<em
          v-if="call.unread.value && !isChatSeen"
        >{{ call.unread.value }}<span class="cache"> {{ t('room.live.unread', { n: call.unread.value }, call.unread.value) }}</span></em>
      </button>
      <button
        type="button"
        class="turn"
        :aria-pressed="call.isAudioOnly.value"
        @click="call.setAudioOnly(!call.isAudioOnly.value)"
      >
        <span
          class="icon icon-audio"
          aria-hidden="true"
        />{{ t('room.live.audio') }}
      </button>
      <button
        v-if="isGroup && side === 'mother'"
        type="button"
        class="turn"
        :aria-pressed="call.hasHand.value"
        @click="call.setHand(!call.hasHand.value)"
      >
        <span
          class="icon icon-hand"
          aria-hidden="true"
        />{{ t('room.live.hand') }}
      </button>
      <button
        v-if="call.canShare.value"
        type="button"
        class="turn"
        :aria-pressed="call.isSharing.value"
        @click="call.setScreen(!call.isSharing.value)"
      >
        <span
          class="icon icon-screen"
          aria-hidden="true"
        />{{ t('room.live.share') }}
      </button>
      <button
        type="button"
        class="quit"
        @click="askQuit"
      >
        <span
          class="icon icon-hang"
          aria-hidden="true"
        />{{ t('room.live.leave') }}
      </button>
    </footer>

    <div
      v-if="isQuitting"
      class="veil"
      @click.self="isQuitting = false"
    >
      <div
        ref="quit"
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quit-title"
        @keydown.esc="isQuitting = false"
      >
        <h2 id="quit-title">
          {{ t('room.quit.title') }}
        </h2>
        <button
          class="btn"
          type="button"
          @click="emit('ended')"
        >
          {{ t(isGroup ? 'room.quit.endAll' : 'room.quit.end') }}
        </button>
        <p class="s">
          {{ t(isGroup ? 'room.quit.endAllText' : 'room.quit.endText') }}
        </p>
        <button
          class="btn line"
          type="button"
          @click="emit('left')"
        >
          {{ t('room.quit.pause') }}
        </button>
        <p class="s">
          {{ t('room.quit.pauseText') }}
        </p>
        <button
          class="lien"
          type="button"
          @click="isQuitting = false"
        >
          {{ t('room.quit.stay') }}
        </button>
      </div>
    </div>
    <CallSounds :people="others" />
  </div>
</template>

<style scoped>
.call { --focus: #fff; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: 100dvh; padding: 1.25rem 1.625rem; background: #2b2138; color: #fff; }
header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding-bottom: 1rem; }
header h1 { font-size: 1.25rem; line-height: 1.3; }
header p { font-size: .9375rem; }
.scene { display: grid; grid-template-columns: minmax(0, 1fr) 20rem; gap: 1.125rem; min-height: 0; }
.cam { position: relative; display: grid; min-height: 0; border-radius: 24px; }
.cam > .big, .cam > .grid, .cam > .screen, .cam > .alone { grid-area: 1 / 1; container-type: inline-size; }
.alone { place-self: center; padding: 1.25rem; text-align: center; }
.mine { position: absolute; z-index: 2; right: 1.125rem; bottom: 1.125rem; width: 13.125rem; height: 8.5rem; }
.screen { position: relative; min-height: 0; border-radius: 24px; background: #1f182a; overflow: hidden; }
.grid { display: grid; gap: .625rem; min-height: 0; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); grid-auto-rows: minmax(8rem, 1fr); overflow-y: auto; }
.cam:has(.strip) { grid-template-rows: minmax(0, 1fr) auto; gap: .625rem; }
.cam:has(.strip) > .strip { grid-area: 2 / 1; }
.strip { grid-auto-flow: column; grid-auto-columns: 10rem; grid-template-columns: none; grid-auto-rows: 7rem; overflow: auto hidden; }
.bands { position: absolute; z-index: 3; top: .75rem; left: .75rem; right: .75rem; display: grid; gap: .5rem; justify-items: center; }
.bands p { max-width: 34rem; padding: .625rem .875rem; border-radius: 14px; background: #fbebbe; color: #3a2e4a; font-weight: 500; }

aside { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; padding: 1rem 1.25rem; border-radius: 24px; background: var(--craie); color: var(--encre); --focus: var(--encre); }
aside:focus { outline: none; }
.body { display: flex; flex-direction: column; justify-content: space-between; gap: 1rem; min-height: 0; overflow-y: auto; }
.body > :first-child { flex: 1; }
.tabs { display: flex; gap: .25rem; margin-bottom: 1rem; padding: .25rem; border-radius: 14px; background: var(--voile); }
.tabs button { flex: 1; padding: 0 .5rem; border: 0; border-radius: 11px; background: none; color: inherit; font: inherit; font-size: .9375rem; font-weight: 500; cursor: pointer; }
.tabs [aria-pressed='true'] { background: var(--craie); font-weight: 600; box-shadow: inset 0 0 0 1px var(--bord-doux); }
.shut, .side { display: none !important; }

.controls { display: flex; justify-content: center; gap: .75rem; padding-top: 1rem; }
.controls button, .round { position: relative; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: .25rem; min-width: 5.75rem; min-height: 3.75rem; padding: .5rem .75rem; border: 0; border-radius: 14px; background: #46395a; color: #fff; font: inherit; font-size: .875rem; font-weight: 500; cursor: pointer; }
.controls button:hover { background: #55466c; }
.controls [aria-pressed='false']:not(.turn), .controls .turn[aria-pressed='true'] { background: #fff; color: #3a2e4a; }
.controls .quit { margin-left: 1rem; background: #c23a5c; }
.controls .quit:hover { background: #a82f4e; }
.controls em { position: absolute; top: .375rem; right: 1.25rem; min-width: 1.25rem; height: 1.25rem; padding: 0 .375rem; border-radius: 10px; background: #f4b4c3; color: #3a2e4a; font-size: .8125rem; font-style: normal; font-weight: 600; line-height: 1.25rem; text-align: center; }
.veil { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 1rem; background: rgb(31 24 42 / .6); }
.sheet { display: grid; gap: .625rem; width: min(100%, 26rem); padding: 1.5rem; border-radius: 24px; background: var(--craie); color: var(--encre); --focus: var(--encre); }
.sheet .s + .btn { margin-top: .5rem; }

@media (max-width: 63.99rem) {
  .call { padding: .875rem; padding-bottom: max(.875rem, env(safe-area-inset-bottom)); }
  header { flex-wrap: wrap; padding-bottom: .75rem; }
  header > div:first-child { flex: 1 1 0; min-width: 0; }
  .side { display: inline-flex !important; flex: none; min-width: 4.5rem; min-height: 2.75rem; }
  .scene { position: relative; grid-template-columns: minmax(0, 1fr); }
  .mine { right: .75rem; bottom: .75rem; width: 7.5rem; height: 9.375rem; }
  aside { display: none; }
  /* Le panneau s'arrête au-dessus des commandes : micro et « Quitter » restent sous le pouce */
  .open aside { position: absolute; z-index: 10; inset: auto 0 0; display: grid; height: min(100%, 30rem); }
  .shut { display: grid !important; flex: none !important; place-items: center; width: 2.75rem; }
  .controls { gap: .375rem; padding-top: .75rem; }
  .controls button { flex: 1 1 auto; min-width: 2.75rem; padding: .375rem .125rem; font-size: .8125rem; white-space: nowrap; }
  .controls .quit { margin-left: 0; }
  .controls em { right: .25rem; }
}
@media (max-width: 63.99rem) and (orientation: portrait) {
  .few:not(.strip) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .few:not(.strip) > :last-child:nth-child(odd):not(:first-child) { grid-column: 1 / -1; }
}
@media (max-width: 47.99rem) {
  .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(7.5rem, 1fr); }
  .controls .icon { width: 1.375rem; height: 1.375rem; }
}
@media (max-width: 23.99rem) {
  .call { padding-inline: .625rem; }
  header h1 { font-size: 1.125rem; }
  .controls { gap: .25rem; }
  .controls button { flex: 1 1 0; padding-inline: 0; font-size: .75rem; line-height: 1.15; white-space: normal; }
}
/* Téléphone couché : tout l'espace à l'image. */
@media (max-height: 30rem) and (orientation: landscape) {
  .call { padding: .5rem .75rem; }
  header { padding-bottom: .375rem; }
  .controls { padding-top: .375rem; }
  .controls button { flex-direction: row; min-height: 2.75rem; }
  .mine { width: 8rem; height: 5rem; }
}
</style>
