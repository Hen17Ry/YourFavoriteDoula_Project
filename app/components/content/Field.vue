<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { Block } from '#shared/utils/blocks'
import type { Body, Field, FileValue, ImageValue } from '#shared/utils/content-fields'

/** Un champ de l'éditeur : son nom, où il apparaît, un exemple, puis ce qu'il faut pour l'écrire. Un tableau contient d'autres champs. */
const { field, problem = '', inner = false } = defineProps<{ field: Field, problem?: string, inner?: boolean }>()
const model = defineModel<unknown>({ required: true })
const words = getFieldWords(field.name)
const id = inner ? useId() : `champ-${field.name}`, helpId = `${id}-aide`
const isFile = ['image', 'video', 'audio', 'sheet'].includes(field.type)
/** Un groupe de champs a une légende ; un champ seul, une étiquette. */
const isGroup = ['blocks', 'lines', 'rows'].includes(field.type)
const INPUTS: Partial<Record<Field['type'], { type: string, inputmode?: 'tel' | 'url' }>> = { line: { type: 'text' }, tel: { type: 'text', inputmode: 'tel' }, url: { type: 'text', inputmode: 'url' }, day: { type: 'date' } }
const string = computed({ get: () => String(model.value ?? ''), set: value => model.value = value })
const rowsOf = (value: string) => Math.min(20, Math.max(3, value.split('\n').reduce((sum, line) => sum + Math.ceil((line.length + 1) / 66), 0)))

const list = useTemplateRef('list')
const items = computed(() => model.value as unknown[])
const EMPTY: Partial<Record<Field['type'], unknown>> = { check: false, blocks: [], lines: [], rows: [] }
const lineName = (index: number) => {
  const item = items.value[index]
  if (field.type === 'lines') return text.fields.line.replace('{n}', String(index + 1))
  // Le premier texte de la ligne la nomme : « Et si je rate une séance ? »
  const row = item as Body, first = field.columns!.filter(({ type, fixed }) => !fixed && (type === 'line' || type === 'text')).map(({ name }) => String(row[name] ?? '')).filter(Boolean)
  const choices = field.columns!.filter(({ type }) => type === 'choice').map(({ name }) => row[name] ? getOption(name, String(row[name])) : '').filter(Boolean)
  return [words.row ? `${words.row} ${index + 1}` : text.fields.line.replace('{n}', String(index + 1)), ...choices, first[0] ?? text.fields.emptyRow].join(', ')
}
async function focus(index: number) {
  await nextTick()
  const row = list.value?.children[index]
  row?.querySelector('details')?.setAttribute('open', '')
  row?.querySelector<HTMLElement>('input, textarea, select')?.focus()
}
function add() {
  items.value.push(field.type === 'lines' ? '' : Object.fromEntries(field.columns!.map(({ name, type, auto }) => [name, auto ? crypto.randomUUID().slice(0, 8) : EMPTY[type] ?? ''])))
  return focus(items.value.length - 1)
}
function move(index: number, step: -1 | 1) {
  const [item] = items.value.splice(index, 1)
  items.value.splice(index + step, 0, item)
  return focus(index + step)
}
function remove(index: number) {
  items.value.splice(index, 1)
  return focus(Math.max(0, index - 1))
}
function toggle(option: string, isOn: boolean) {
  const chosen = new Set(model.value as string[])
  if (isOn) chosen.add(option)
  else chosen.delete(option)
  model.value = field.options!.filter(value => chosen.has(value))
}

const captionsBad = ref(false)
async function readCaptions(event: Event) {
  const target = event.target as HTMLInputElement, file = target.files?.[0]
  target.value = ''
  if (!file) return
  const source = file.size < 200_000 ? await file.text() : ''
  captionsBad.value = !source.includes('-->')
  // Un fichier .srt écrit les millisecondes avec une virgule
  if (!captionsBad.value) model.value = source.replace(/(\d{2}:\d{2}),(\d{3})/g, '$1.$2')
}
</script>

<template>
  <component
    :is="isGroup ? 'fieldset' : 'div'"
    class="one"
    :class="[`is-${field.type}`, { inner }]"
  >
    <legend
      v-if="isGroup"
      :id="id"
      tabindex="-1"
    >
      {{ words.label }}<small v-if="field.optional"> ({{ text.fields.optional }})</small>
    </legend>
    <label
      v-else-if="field.type !== 'check'"
      :for="id"
    >{{ words.label }}<small v-if="field.optional"> ({{ text.fields.optional }})</small></label>
    <p
      v-if="problem"
      class="problem"
    >
      {{ problem }}
    </p>
    <div
      v-if="words.where || words.example"
      :id="helpId"
      class="help"
    >
      <p v-if="words.where">
        {{ text.fields.where.replace('{where}', words.where) }}
      </p>
      <p v-if="words.example">
        {{ text.fields.example.replace('{example}', words.example) }}
      </p>
    </div>

    <div
      v-if="INPUTS[field.type]"
      class="field"
    >
      <input
        :id="id"
        v-model="string"
        v-bind="INPUTS[field.type]"
        :maxlength="field.max"
        :readonly="field.fixed"
        :aria-describedby="helpId"
        :spellcheck="field.type === 'line'"
      >
    </div>
    <div
      v-else-if="field.type === 'text'"
      class="field"
    >
      <textarea
        :id="id"
        v-model="string"
        :rows="rowsOf(string)"
        :maxlength="field.max"
        :aria-describedby="helpId"
      />
    </div>
    <div
      v-else-if="field.type === 'choice'"
      class="field"
    >
      <select
        :id="id"
        v-model="string"
        :aria-describedby="helpId"
      >
        <option value="">
          {{ text.fields.none }}
        </option>
        <option
          v-for="option in field.options"
          :key="option"
          :value="option"
        >
          {{ getOption(field.name, option) }}
        </option>
      </select>
    </div>
    <label
      v-else-if="field.type === 'check'"
      class="check"
    ><input
      :checked="Boolean(model)"
      type="checkbox"
      @change="model = ($event.target as HTMLInputElement).checked"
    > <span>{{ words.label }}</span></label>
    <ContentBlockEditor
      v-else-if="field.type === 'blocks'"
      v-model="(model as Block[])"
      :label="words.label"
      :help-id="helpId"
    />
    <ContentFile
      v-else-if="isFile"
      v-model="(model as ImageValue | FileValue | null)"
      :field="field"
      :input-id="id"
      :help-id="helpId"
    />
    <template v-else-if="field.type === 'captions'">
      <input
        :id="`${id}-fichier`"
        class="cache"
        type="file"
        accept=".vtt,.srt,text/vtt"
        @change="readCaptions"
      >
      <label
        class="pick"
        :for="`${id}-fichier`"
      >{{ text.files.captions }}</label>
      <p
        v-if="captionsBad"
        class="notice"
        role="alert"
      >
        {{ text.files.captionsBad }}
      </p>
      <div class="field">
        <textarea
          :id="id"
          v-model="string"
          :rows="string ? 10 : 3"
          spellcheck="false"
          :aria-describedby="helpId"
        />
      </div>
    </template>
    <div
      v-else-if="field.type === 'lines' && field.options"
      class="options"
    >
      <label
        v-for="option in field.options"
        :key="option"
        class="check"
      ><input
        type="checkbox"
        :checked="(model as string[]).includes(option)"
        @change="toggle(option, ($event.target as HTMLInputElement).checked)"
      > <span>{{ getOption(field.name, option) }}</span></label>
    </div>
    <template v-else>
      <div
        ref="list"
        class="list"
      >
        <div
          v-for="(_, index) in items"
          :key="index"
          class="entry"
        >
          <template v-if="field.type === 'lines'">
            <div class="field">
              <textarea
                v-model="(items[index] as string)"
                rows="2"
                maxlength="600"
                :aria-label="`${words.label}, ${lineName(index)}`"
              />
            </div>
            <ContentTools
              :name="lineName(index)"
              :index="index"
              :count="items.length"
              @move="step => move(index, step)"
              @remove="remove(index)"
            />
          </template>
          <template v-else>
            <details :open="items.length < 9">
              <summary>{{ lineName(index) }}</summary>
              <div class="columns">
                <template
                  v-for="column in field.columns"
                  :key="column.name"
                >
                  <ContentField
                    v-if="!column.fixed || column.type !== 'line'"
                    v-model="(items[index] as Body)[column.name]"
                    :field="column"
                    inner
                  />
                </template>
              </div>
            </details>
            <ContentTools
              :name="lineName(index)"
              :index="index"
              :count="items.length"
              :fixed="field.fixed"
              @move="step => move(index, step)"
              @remove="remove(index)"
            />
          </template>
        </div>
      </div>
      <button
        v-if="!field.fixed && items.length < (field.max ?? 20)"
        class="pick"
        type="button"
        @click="add"
      >
        {{ words.add ?? text.fields.add }}
      </button>
    </template>

    <ContentAdvice
      v-if="field.type === 'text' || (field.type === 'blocks' && field.words)"
      :source="toPlain(field, model)"
      :words="field.words"
    />
    <slot />
  </component>
</template>

<style scoped>
.one { min-width: 0; margin: 0; padding: 0; border: 0; }
.one:not(.inner) { padding: 1.75rem 0; }
/* Flottante : une légende se pose sinon sur le filet du dessus */
legend { float: left; width: 100%; padding: 0; }
legend + * { clear: both; }
.one > legend, .one > label:not(.check) { display: block; font-size: 1.25rem; font-weight: 600; }
.inner > legend, .inner > label:not(.check) { font-size: 1.0625rem; }
legend:focus { outline: none; }
legend small, label small { font-size: 1rem; font-weight: 400; }
.help { margin: .125rem 0 .625rem; font-size: 1rem; }
.problem { width: fit-content; margin: .25rem 0; padding: 0 .5rem; background: var(--beurre); font-weight: 500; color: var(--alerte); }
.inner + .inner { margin-top: .75rem; }
.entry { display: flex; align-items: flex-start; gap: .5rem; padding: .5rem 0; border-top: 1px solid var(--trait); }
.entry > :is(.field, details) { flex: 1; min-width: 0; }
.entry .field textarea { min-height: 3.25rem; }
summary { min-height: 2.75rem; padding: .625rem 0; font-weight: 600; cursor: pointer; }
.columns { padding: .25rem 0 1rem; }
.options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); }
.pick { display: inline-flex; align-items: center; min-height: 2.75rem; margin: .5rem 0; padding: 0 1rem; font: inherit; font-weight: 600; color: inherit; border: 1.5px solid var(--bord-doux); border-radius: 12px; background: var(--craie); cursor: pointer; }
.pick:hover { background: var(--rose-peche); }
input:focus-visible + .pick { outline: 3px solid var(--encre); outline-offset: 3px; }
</style>
