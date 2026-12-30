<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { Field, FileKind, FileValue, ImageValue } from '#shared/utils/content-fields'
import { FILE_RULES } from '#shared/utils/content-fields'

/** Une image, une vidéo, un audio ou un PDF. L'envoi montre sa progression et reprend après une coupure. */
const { field, inputId, helpId } = defineProps<{ field: Field, inputId: string, helpId?: string }>()
const model = defineModel<ImageValue | FileValue | null>({ required: true })
const { id, files } = inject(editorKey)!
const kind = field.type.toUpperCase() as FileKind
const { state, percent, problem, kept, send, stop } = useUpload(id, kind, field.name)
const status = ref('')
const input = useTemplateRef('input')
const known = computed(() => files.value.filter(file => file.kind === kind && file.id !== model.value?.file))
const current = computed(() => files.value.find(file => file.id === model.value?.file))
const image = computed(() => kind === 'IMAGE' ? model.value as ImageValue | null : null)
const max = Math.round(FILE_RULES[kind].max / 1024 / 1024)
/** Un aplat de quelques kilooctets n'affiche pas « 0 Mo ». */
const weigh = (size: number) => (size < 1024 * 1024 ? text.files.small : text.files.size).replace('{n}', (size < 1024 * 1024 ? Math.ceil(size / 1024) : size / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 }))

async function use(file: KnownFile) {
  problem.value = null
  if (kind === 'IMAGE') model.value = { file: file.id, alt: '', width: file.width!, height: file.height! }
  else if (kind === 'SHEET') model.value = { file: file.id }
  else {
    const seconds = await readSeconds(file.id, field.type as 'video')
    if (seconds === null) return void (problem.value = 'unreadable')
    model.value = { file: file.id, seconds }
  }
  status.value = text.files.done
}
async function choose(event: Event) {
  const target = event.target as HTMLInputElement, file = target.files?.[0]
  target.value = ''
  status.value = ''
  if (!file) return
  if (file.size > FILE_RULES[kind].max) return void (problem.value = 'size')
  const ready = await send(file)
  if (!ready) return
  files.value = [ready, ...files.value.filter(item => item.id !== ready.id)]
  await use(ready)
}
</script>

<template>
  <div class="file">
    <div
      v-if="model"
      class="now"
    >
      <img
        v-if="image"
        :src="getPreview(image.file, 480)"
        :width="image.width"
        :height="image.height"
        alt=""
      >
      <component
        :is="field.type"
        v-else-if="kind !== 'SHEET'"
        controls
        preload="metadata"
        :src="getPreview(model.file)"
        :aria-label="current?.label"
      />
      <div>
        <p>
          {{ current ? `${current.label}, ${weigh(current.size)}` : '' }}
        </p>
        <a
          v-if="kind === 'SHEET'"
          class="lien"
          :href="getPreview(model.file)"
          target="_blank"
          rel="noopener"
        >{{ text.files.open }}</a>
        <button
          class="lien"
          type="button"
          @click="model = null"
        >
          {{ text.files.remove }}
        </button>
      </div>
    </div>
    <div
      v-if="image"
      class="field alt"
    >
      <label :for="`${inputId}-alt`">{{ text.files.alt }}</label>
      <input
        :id="`${inputId}-alt`"
        v-model="image.alt"
        type="text"
        maxlength="300"
        :aria-describedby="`${inputId}-alt-help`"
      >
      <small :id="`${inputId}-alt-help`">{{ text.files.altHelp }}</small>
      <p
        v-if="image.width < 960"
        class="small"
      >
        {{ text.files.errors.small }}
      </p>
    </div>
    <div
      v-if="state !== 'idle'"
      class="sending"
    >
      <progress
        :value="percent"
        max="100"
        :aria-label="text.files.progress.replace('{n}', String(percent))"
      />
      <p>{{ state === 'checking' ? text.files.checking : (state === 'waiting' ? text.files.waiting : text.files.progress).replace('{n}', String(percent)) }}</p>
      <button
        v-if="state !== 'checking'"
        class="lien"
        type="button"
        @click="stop"
      >
        {{ text.files.stop }}
      </button>
    </div>
    <template v-else>
      <p
        v-if="kept"
        class="kept"
      >
        {{ text.files.resume.replace('{name}', kept.name).replace('{n}', String(kept.part)) }}
      </p>
      <!-- Le vrai champ reste là pour le clavier et les lecteurs d'écran -->
      <input
        :id="inputId"
        ref="input"
        class="cache"
        type="file"
        :accept="FILE_RULES[kind].accept"
        :aria-describedby="helpId"
        @change="choose"
      >
      <label
        class="pick"
        :for="inputId"
      >{{ model ? text.files.change : text.files.choose[kind] }}</label>
    </template>
    <p
      v-if="problem"
      class="notice"
      role="alert"
    >
      {{ text.files.errors[problem].replace('{max}', String(max)) }}
    </p>
    <p
      class="cache"
      role="status"
    >
      {{ status }}
    </p>
    <details v-if="known.length && state === 'idle'">
      <summary>{{ text.files.known }}</summary>
      <ul>
        <li
          v-for="file in known"
          :key="file.id"
        >
          <button
            class="lien"
            type="button"
            :aria-label="text.files.use.replace('{name}', file.label)"
            @click="use(file)"
          >
            {{ file.label }}
          </button> {{ weigh(file.size) }}
        </li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.file { display: grid; justify-items: start; gap: .75rem; }
.now { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
.now img { width: 9rem; height: auto; border-bottom: 6px solid var(--rose); }
.now video { width: min(100%, 24rem); height: auto; }
.now .lien { margin-right: 1.25rem; }
.alt { width: 100%; }
small, .small { display: block; margin-top: .25rem; font-size: 1rem; }
.pick { display: inline-flex; align-items: center; min-height: 2.75rem; padding: 0 1rem; font-weight: 600; border: 1.5px solid var(--bord-doux); border-radius: 12px; background: var(--craie); cursor: pointer; }
.pick:hover { background: var(--rose-peche); }
input:focus-visible + .pick { outline: 3px solid var(--encre); outline-offset: 3px; }
.sending { width: 100%; }
progress { display: block; width: 100%; height: .75rem; appearance: none; border: 0; background: var(--rose-peche); accent-color: var(--action); }
progress::-webkit-progress-bar { background: var(--rose-peche); }
progress::-webkit-progress-value { background: var(--action); }
progress::-moz-progress-bar { background: var(--action); }
.sending p { margin-top: .5rem; font-variant-numeric: tabular-nums; }
.kept { padding: .5rem .75rem; background: var(--beurre); }
.notice { margin: 0; }
summary { display: list-item; min-height: 2.75rem; padding: .5rem 0; cursor: pointer; }
</style>
