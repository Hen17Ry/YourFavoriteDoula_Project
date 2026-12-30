<script setup lang="ts">
import type { Block } from '#shared/utils/blocks'
import type { Body, Field, FileValue, ImageValue } from '#shared/utils/content-fields'
import text from '~~/i18n/pages/editeur.fr.json'

/** Un contenu à lire, champ par champ : pour un relecteur, et pour l'administrateur qui vérifie un profil. */
const { fields, body, groups = null, kinds = {} } = defineProps<{ fields: readonly Field[], body: Body, /** Phrases du site rangées par écran. */ groups?: { title: string | null, lines: string[] }[] | null, /** Ce qu'est une phrase à l'écran : bouton, ou message d'erreur. */ kinds?: Record<string, 'button' | 'warning'> }>()
defineSlots<{ default: (props: { field: Field }) => unknown }>()
/** « {doula} » se remplit à l'envoi : ici, le mot dit ce qui viendra. */
const fill = (line: string) => line.replace(/\{(\w+)\}/g, (found, name) => name in text.slots ? `[${text.slots[name as 'doula']}]` : found)
const isEmpty = (value: unknown) => value === null || value === '' || (Array.isArray(value) && !value.length)
const rowsOf = (field: Field) => body[field.name] as Body[]
</script>

<template>
  <div class="reading">
    <section
      v-for="field in fields"
      :key="field.name"
      :data-field="field.name"
    >
      <h3>{{ getFieldWords(field.name).label }}</h3>
      <p
        v-if="isEmpty(body[field.name])"
        class="none"
      >
        {{ text.fields.none }}
      </p>
      <ContentBlocks
        v-else-if="field.type === 'blocks'"
        :blocks="(body[field.name] as Block[])"
        :level="3"
      >
        <template #auto="{ part }">
          <p class="auto">
            {{ text.blocks.auto[part as 'prices'] }}
          </p>
        </template>
      </ContentBlocks>
      <figure v-else-if="field.type === 'image'">
        <img
          :src="getPreview((body[field.name] as ImageValue).file, 960)"
          :width="(body[field.name] as ImageValue).width"
          :height="(body[field.name] as ImageValue).height"
          :alt="(body[field.name] as ImageValue).alt"
        >
        <figcaption>{{ (body[field.name] as ImageValue).alt }}</figcaption>
      </figure>
      <component
        :is="field.type"
        v-else-if="field.type === 'video' || field.type === 'audio'"
        controls
        preload="metadata"
        :src="getPreview((body[field.name] as FileValue).file)"
        :aria-label="getFieldWords(field.name).label"
      />
      <p v-else-if="field.type === 'sheet'">
        <a
          class="lien"
          :href="getPreview((body[field.name] as FileValue).file)"
          target="_blank"
          rel="noopener"
        >{{ text.files.open }}</a>
      </p>
      <template v-else-if="field.type === 'lines' && groups">
        <div
          v-for="(group, index) in groups"
          :key="index"
          class="screen"
        >
          <h4>{{ group.title ?? text.otherLines }}</h4>
          <ul>
            <li
              v-for="line in group.lines"
              :key="line"
            >
              {{ fill(line) }}<span
                v-if="kinds[line]"
                class="s"
              >{{ text.lineKinds[kinds[line]!] }}</span>
            </li>
          </ul>
        </div>
      </template>
      <ul v-else-if="field.type === 'lines'">
        <li
          v-for="(item, index) in (body[field.name] as string[])"
          :key="index"
        >
          {{ field.options ? getOption(field.name, item) : item }}
        </li>
      </ul>
      <ol v-else-if="field.type === 'rows'">
        <li
          v-for="(row, index) in rowsOf(field)"
          :key="index"
        >
          <template
            v-for="column in field.columns"
            :key="column.name"
          >
            <p
              v-if="!isEmpty(row[column.name]) && row[column.name] !== false"
              :class="{ first: column === field.columns!.find(item => item.type !== 'choice') }"
            >
              <span class="cache">{{ getFieldWords(column.name).label }} : </span>{{ toPlain(column, row[column.name], getOption) }}
            </p>
          </template>
        </li>
      </ol>
      <p
        v-else
        class="plain"
      >
        {{ toPlain(field, body[field.name], getOption) }}
      </p>
      <slot :field="field" />
    </section>
  </div>
</template>

<style scoped>
section { padding: 1.5rem 0; }
section + section { border-top: 1px solid var(--trait); }
.reading section > h3 { margin-bottom: .5rem; font-size: 1.0625rem; font-weight: 600; }
.plain { white-space: pre-wrap; font-size: 1.1875rem; }
.none, .auto { font-style: italic; }
.auto { padding: .5rem .75rem; background: var(--rose-peche); }
.screen + .screen { margin-top: 1.5rem; }
h4 { margin: 0 0 .375rem; font-size: 1rem; font-weight: 600; }
.screen ul { padding: 0; list-style: none; }
.screen li { padding: .5rem 0; }
.screen .s { display: block; font-size: .875rem; color: var(--gris); }
.screen li + li { border-top: 1px solid var(--trait); }
figure { margin: 0; }
img, video { display: block; width: min(100%, 32rem); height: auto; }
figcaption { margin-top: .375rem; }
ul { list-style: disc; padding-left: 1.25rem; }
ol { margin: 0; padding: 0; list-style: none; }
ol li { padding: .625rem 0; }
ol li + li { border-top: 1px solid var(--trait); }
.first { font-weight: 600; }
</style>
