<script setup lang="ts">
import type { ModuleSlug } from '#shared/utils/program'
import { formatClock } from '#shared/utils/program'

/** Lecteur vidéo ou audio. Les commandes sont sous l'image, à portée du pouce : elles ne cachent ni les sous-titres, ni la référence. */
const props = defineProps<{ slug: ModuleSlug, kind: 'video' | 'audio', number: number, start: number, seconds: number | null, hasCaptions?: boolean, reference: string }>()
const emit = defineEmits<{ save: [position: number, keepalive: boolean] }>()
const { t } = useI18n()
const media = useTemplateRef<HTMLMediaElement>('media'), box = useTemplateRef('box')
const player = usePlayer(media, {
  slug: props.slug, kind: props.kind, start: props.start, seconds: props.seconds,
  neutralTitle: t(props.kind === 'video' ? 'program.player.neutralVideo' : 'program.player.neutralAudio', { n: props.number }),
  save: (position, keepalive = false) => emit('save', position, keepalive),
})
const { position, duration, isPlaying, isBusy, isReady, problem, quality, heights, play, pause, seek, setQuality, events } = player
const RATES = [0.75, 1, 1.25, 1.5, 2]
const rate = ref(1)
watch(rate, value => player.setRate(value))
const id = useId()
const time = computed(() => t('program.player.time', { now: formatClock(position.value), total: formatClock(duration.value) }))
const spoken = (value: number) => t('program.player.spoken', { m: Math.floor(value / 60), s: Math.floor(value % 60) })

const captions = ref(true)
function showCaptions() {
  const track = media.value?.textTracks[0]
  if (track) track.mode = captions.value ? 'showing' : 'hidden'
}
watch(captions, showCaptions)
onMounted(showCaptions)

// Le cadre entier passe en plein écran, avec la référence. L'iPhone ne le permet pas : la page s'agrandit à la place.
const isFull = ref(false)
async function toggleFull() {
  if (document.fullscreenElement) return document.exitFullscreen()
  if (isFull.value) {
    isFull.value = false
    return
  }
  isFull.value = true
  if (document.fullscreenEnabled) await box.value?.requestFullscreen().catch(() => {})
}
const onFullChange = () => {
  if (!document.fullscreenElement) isFull.value = false
}
onMounted(() => document.addEventListener('fullscreenchange', onFullChange))
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullChange)
  document.documentElement.style.removeProperty('overflow')
})
watch(isFull, value => document.documentElement.style.setProperty('overflow', value ? 'hidden' : ''))
defineExpose({ pause, resumeAt: (at: number) => {
  position.value = at
} })
</script>

<template>
  <div
    ref="box"
    class="player"
    :class="[kind, { full: isFull }]"
    role="group"
    :aria-label="t(`program.player.${kind}`)"
    @keydown.esc="isFull = false"
  >
    <div
      v-if="kind === 'video'"
      class="screen"
    >
      <video
        ref="media"
        preload="none"
        playsinline
        disablepictureinpicture
        disableremoteplayback
        v-on="{ playing: events.onPlaying, pause: events.onPause, timeupdate: events.onTimeupdate, durationchange: events.onDurationchange, waiting: events.onWaiting, ended: events.onEnded, error: events.onError }"
        @click="isPlaying ? pause() : play()"
      >
        <track
          v-if="hasCaptions"
          kind="captions"
          srclang="fr"
          :label="t('program.player.french')"
          :src="`/api/program/captions?slug=${slug}`"
          default
        >
      </video>
      <!-- Avant la première lecture : le paysage de l'étape, à la place d'un écran noir -->
      <ProgramScene
        v-if="!position && !isPlaying && !isBusy"
        :slug="slug"
      />
      <span
        class="mark"
        aria-hidden="true"
      >{{ reference }}</span>
    </div>
    <audio
      v-else
      ref="media"
      preload="none"
      v-on="{ playing: events.onPlaying, pause: events.onPause, timeupdate: events.onTimeupdate, durationchange: events.onDurationchange, waiting: events.onWaiting, ended: events.onEnded, error: events.onError }"
    />
    <div class="controls">
      <p
        v-if="!isReady"
        class="slow"
      >
        {{ t('program.player.needsScript') }}
      </p>
      <label
        class="cache"
        :for="`${id}-seek`"
      >{{ t('program.player.seek') }}</label>
      <input
        :id="`${id}-seek`"
        type="range"
        min="0"
        :max="Math.max(1, Math.round(duration))"
        step="1"
        :value="Math.round(position)"
        :aria-valuetext="spoken(position)"
        :style="{ '--fait': `${duration ? position / duration * 100 : 0}%` }"
        @input="seek(Number(($event.target as HTMLInputElement).value))"
      >
      <p class="time">
        {{ time }}
      </p>
      <div class="main">
        <button
          type="button"
          class="skip"
          :aria-label="t('program.player.back')"
          @click="seek(position - 10)"
        >
          <span
            class="icon icon-minus"
            aria-hidden="true"
          /><span aria-hidden="true">10</span>
        </button>
        <button
          type="button"
          class="play"
          :aria-label="t(isPlaying ? 'program.player.pause' : 'program.player.play')"
          :aria-busy="isBusy"
          @click="isPlaying ? pause() : play()"
        >
          <span
            class="icon"
            :class="isPlaying ? 'icon-pause' : 'icon-play'"
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          class="skip"
          :aria-label="t('program.player.forward')"
          @click="seek(position + 10)"
        >
          <span
            class="icon icon-plus"
            aria-hidden="true"
          /><span aria-hidden="true">10</span>
        </button>
      </div>
      <p
        class="state"
        role="status"
      >
        {{ problem ? t(`program.player.${problem}`) : isBusy ? t('program.player.loading') : '' }}
      </p>
      <div class="more">
        <label class="choice"><span>{{ t('program.player.rate') }}</span>
          <select v-model="rate">
            <option
              v-for="value in RATES"
              :key="value"
              :value="value"
            >{{ value === 1 ? t('program.player.normal') : t('program.player.times', { n: String(value).replace('.', ',') }) }}</option>
          </select>
        </label>
        <template v-if="kind === 'video'">
          <label class="choice"><span>{{ t('program.player.quality') }}</span>
            <select
              :value="quality"
              @change="setQuality(($event.target as HTMLSelectElement).value === 'auto' ? 'auto' : Number(($event.target as HTMLSelectElement).value))"
            >
              <option value="auto">{{ t('program.player.auto') }}</option>
              <option
                v-for="height in heights"
                :key="height"
                :value="height"
              >{{ t('program.player.height', { n: height }) }}</option>
            </select>
          </label>
          <button
            v-if="hasCaptions"
            type="button"
            class="tool"
            :aria-pressed="captions"
            @click="captions = !captions"
          >
            <span
              class="icon icon-captions"
              aria-hidden="true"
            />{{ t('program.player.captions') }}
          </button>
          <button
            type="button"
            class="tool"
            @click="toggleFull"
          >
            <span
              class="icon"
              :class="isFull ? 'icon-small' : 'icon-full'"
              aria-hidden="true"
            />{{ t(isFull ? 'program.player.small' : 'program.player.full') }}
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.player { display: flex; flex-direction: column; overflow: hidden; background: var(--teinte); border-radius: 24px; }
.screen { position: relative; overflow: hidden; background: var(--ecran); }
.screen > .scene { position: absolute; inset: 0; aspect-ratio: auto; border-radius: 0; pointer-events: none; }
video { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: contain; cursor: pointer; }
video::cue { font-family: var(--texte); font-size: 1.0625rem; color: #fffbf6; background: rgb(43 34 56 / .88); }
/* En haut : les sous-titres sont en bas */
.mark { position: absolute; top: .75rem; right: .75rem; padding: .0625rem .5rem; font-size: .8125rem; font-variant-numeric: tabular-nums; color: #fffbf6; background: rgb(43 34 56 / .72); border-radius: 8px; pointer-events: none; }
.controls { display: grid; gap: .25rem; padding: .5rem 1.125rem 1.125rem; }
input[type='range'] { --rail: linear-gradient(90deg, var(--action) var(--fait), transparent var(--fait)) center / 100% .375rem no-repeat, linear-gradient(var(--rail-vide), var(--rail-vide)) center / 100% .375rem no-repeat; width: 100%; height: 2.75rem; margin: 0; background: var(--rail); appearance: none; cursor: pointer; }
input[type='range']::-webkit-slider-thumb { appearance: none; width: 1.25rem; height: 1.25rem; background: var(--action); border: 3px solid var(--craie); border-radius: 50%; }
input[type='range']::-moz-range-thumb { width: 1rem; height: 1rem; background: var(--action); border: 3px solid var(--craie); border-radius: 50%; }
.time { font-size: .9375rem; font-variant-numeric: tabular-nums; }
.main { display: flex; align-items: center; justify-content: center; gap: 1.25rem; }
button { display: inline-flex; align-items: center; justify-content: center; font: inherit; font-weight: 600; color: inherit; background: none; border: 0; cursor: pointer; }
.play { width: 4.5rem; height: 4.5rem; color: var(--craie); background: var(--action); border-radius: 50%; }
.play:hover { background: var(--prune-clair); }
.play .icon { width: 1.75rem; height: 1.75rem; }
.skip { gap: .25rem; min-width: 3.5rem; min-height: 3.5rem; border-radius: 50%; font-variant-numeric: tabular-nums; }
.skip .icon { width: 1.5rem; height: 1.5rem; }
.skip:hover, .tool:hover { background: rgb(255 255 255 / .35); }
.state { min-height: 1.6em; font-weight: 500; text-align: center; justify-self: center; }
.more { display: grid; grid-template-columns: 1fr 1fr; gap: .625rem; }
.choice { display: grid; gap: .25rem; font-size: .875rem; }
select { width: 100%; min-height: 2.75rem; padding: 0 2.25rem 0 .75rem; font: inherit; font-size: 1rem; color: inherit; background: var(--craie) var(--chevron) no-repeat right .75rem center / 1rem; border: 1.5px solid var(--bord); border-radius: 12px; appearance: none; }
.tool { gap: .5rem; min-height: 2.75rem; padding: 0 .625rem; border-radius: 12px; box-shadow: inset 0 0 0 1.5px var(--encre); }
.tool[aria-pressed='true'] { color: var(--craie); background: var(--action); }
/* Sans JavaScript, cette phrase apparaît après trois secondes */
.slow { opacity: 0; animation: montre 0s 3s forwards; }
@keyframes montre { to { opacity: 1; } }
.full { position: fixed; z-index: 20; inset: 0; justify-content: space-between; height: 100dvh; padding-bottom: env(safe-area-inset-bottom); border-radius: 0; }
/* L'image prend la place qui reste, jamais plus : elle ne passe pas sur les commandes */
.full .screen { flex: 1; min-height: 0; }
.full video { position: absolute; inset: 0; height: 100%; aspect-ratio: auto; }
@media (min-width: 48rem) {
  .controls { padding: .75rem 1.5rem 1.5rem; }
  .more { grid-template-columns: repeat(4, 1fr); align-items: end; }
  .audio .more { grid-template-columns: 12rem; justify-content: center; }
}
/* Téléphone couché en plein écran : tout tient sur deux lignes */
@media (max-height: 30rem) { .full .more, .full .time { display: none; } .full .controls { grid-template-columns: 1fr auto; align-items: center; } .full .play { width: 3.25rem; height: 3.25rem; } .full .state { grid-column: 1 / -1; min-height: 0; } }
</style>
