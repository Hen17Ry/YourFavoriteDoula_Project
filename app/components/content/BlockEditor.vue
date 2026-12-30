<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { Block, BlockKind } from '#shared/utils/blocks'
import { BLOCK_KINDS, isSafeHref } from '#shared/utils/blocks'

/** L'éditeur par blocs. Ni code, ni couleur, ni police : cinq sortes de blocs, et rien d'autre. */
const { label, helpId } = defineProps<{ label: string, helpId?: string }>()
const model = defineModel<Block[]>({ required: true })
const list = useTemplateRef('list')
const rowsOf = (value: string) => Math.min(24, Math.max(2, value.split('\n').reduce((sum, line) => sum + Math.ceil((line.length + 1) / 62), 0)))
const nameOf = (block: Block, index: number) => `${text.blocks.names[block.kind]} ${index + 1}`

async function focus(index: number) {
  await nextTick()
  list.value?.children[index]?.querySelector<HTMLElement>('textarea, input')?.focus()
}
const create = (kind: Exclude<BlockKind, 'auto'>): Block => kind === 'list' ? { kind, items: [''] } : kind === 'link' ? { kind, text: '', href: '' } : { kind, text: '' }
function add(kind: Exclude<BlockKind, 'auto'>, index = model.value.length) {
  model.value.splice(index, 0, create(kind))
  return focus(index)
}
async function move(index: number, step: -1 | 1) {
  const [block] = model.value.splice(index, 1)
  model.value.splice(index + step, 0, block!)
  await focus(index + step)
}
async function remove(index: number) {
  model.value.splice(index, 1)
  await focus(Math.max(0, index - 1))
}
/** Un bloc tient sur une ligne : Entrée en ouvre un nouveau, et un texte collé se range en paragraphes. */
function write(index: number, value: string) {
  const block = model.value[index]!
  if (block.kind === 'list' || block.kind === 'auto') return
  const [first = '', ...rest] = value.split(/\n+/)
  block.text = first
  if (!rest.length) return
  model.value.splice(index + 1, 0, ...rest.map(line => ({ kind: 'text' as const, text: line.trim() })))
  return focus(index + rest.length)
}
</script>

<template>
  <div
    class="editor"
    role="group"
    :aria-label="label"
    :aria-describedby="helpId"
  >
    <div
      ref="list"
      class="list"
    >
      <div
        v-for="(block, index) in model"
        :key="index"
        class="block"
        :class="block.kind"
      >
        <div class="head">
          <span>{{ text.blocks.names[block.kind] }}</span>
          <ContentTools
            :name="nameOf(block, index)"
            :index="index"
            :count="model.length"
            @move="step => move(index, step)"
            @remove="remove(index)"
          />
        </div>
        <p v-if="block.kind === 'auto'">
          {{ text.blocks.auto[block.name] }}
        </p>
        <template v-else-if="block.kind === 'list'">
          <textarea
            :value="block.items.join('\n')"
            :rows="rowsOf(block.items.join('\n'))"
            :aria-label="`${nameOf(block, index)}. ${text.blocks.listHelp}`"
            @input="block.items = ($event.target as HTMLTextAreaElement).value.split('\n')"
          />
          <small>{{ text.blocks.listHelp }}</small>
        </template>
        <template v-else>
          <textarea
            :value="block.text"
            :rows="block.kind === 'title' || block.kind === 'link' ? 1 : rowsOf(block.text)"
            :aria-label="block.kind === 'link' ? text.blocks.linkText : nameOf(block, index)"
            :placeholder="block.kind === 'link' ? text.blocks.linkText : undefined"
            @input="write(index, ($event.target as HTMLTextAreaElement).value)"
          />
          <template v-if="block.kind === 'link'">
            <input
              v-model.trim="block.href"
              type="text"
              inputmode="url"
              autocapitalize="off"
              spellcheck="false"
              :aria-label="text.blocks.linkHref"
              :placeholder="text.blocks.linkHref"
              :aria-invalid="Boolean(block.href) && !isSafeHref(block.href) || undefined"
            >
            <small>{{ block.href && !isSafeHref(block.href) ? text.blocks.linkBad : text.blocks.linkHelp }}</small>
          </template>
        </template>
      </div>
    </div>
    <div class="add">
      <span>{{ text.blocks.add }}</span>
      <button
        v-for="kind in BLOCK_KINDS"
        :key="kind"
        type="button"
        @click="add(kind)"
      >
        {{ text.blocks.names[kind] }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.editor { border: 1.5px solid var(--bord-doux); border-radius: 12px; background: var(--craie); }
.block { padding: .25rem .875rem .875rem; }
.block + .block { border-top: 1px solid var(--trait); }
.head { display: flex; align-items: center; justify-content: space-between; min-height: 2.75rem; font-size: 1rem; }
.editor .block :is(textarea, input) { display: block; width: 100%; min-height: 2.75rem; padding: .5rem .75rem; font: inherit; color: inherit; background: var(--aube); border: 0; border-radius: 0; resize: vertical; }
.editor .block input { margin-top: .5rem; }
.editor .block input[aria-invalid] { box-shadow: inset 0 0 0 3px var(--action); }
.title textarea { font-size: 1.375rem !important; font-weight: 600 !important; }
.box textarea { background: var(--beurre) !important; }
small { display: block; margin-top: .25rem; font-size: 1rem; }
.auto { background: var(--rose-peche); }
.add { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .75rem .875rem; background: var(--rose-peche); }
.list:not(:empty) + .add { border-top: 1px solid var(--trait); }
.add span { margin-right: .25rem; font-weight: 600; }
.add button { padding: 0 .875rem; font: inherit; font-weight: 600; color: inherit; background: var(--craie); border: 1.5px solid var(--bord-doux); border-radius: 12px; cursor: pointer; }
.add button:hover { background: var(--rose-peche); }
</style>
