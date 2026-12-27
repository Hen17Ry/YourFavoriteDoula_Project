<script setup lang="ts">
import type { SheetPart } from '~/utils/sheet'

/** Le contenu de la feuille. Tailles en points : les mêmes à l'écran, pour la mesure et sur le papier. */
defineProps<{ title: string, details: string, by: string, note: string, parts: SheetPart[], /** Réponses longues, qui passent d'une page à l'autre. */ loose?: string[] }>()
</script>

<template>
  <div class="sheet">
    <div data-block>
      <component
        :is="$attrs['aria-hidden'] ? 'p' : 'h1'"
        class="title"
      >
        {{ title }}
      </component>
      <p
        v-if="details"
        class="details"
      >
        {{ details }}
      </p>
      <p class="by">
        {{ by }}
      </p>
      <p
        v-if="note"
        class="note"
      >
        {{ note }}
      </p>
    </div>
    <template
      v-for="part in parts"
      :key="part.title"
    >
      <div
        v-for="(line, index) in part.lines"
        :key="line.key"
        :data-block="line.key"
        class="block"
        :class="{ loose: loose?.includes(line.key) }"
      >
        <!-- Un titre reste avec sa première ligne -->
        <component
          :is="$attrs['aria-hidden'] ? 'p' : 'h2'"
          v-if="!index"
          class="part"
        >
          {{ part.title }}
        </component>
        <p class="line">
          <span
            v-if="line.box"
            class="box"
            :class="line.box"
            aria-hidden="true"
          /><strong v-if="line.label">{{ line.label }}</strong>
          <span
            v-for="(words, at) in line.texts"
            :key="at"
            class="words"
          >{{ words }}</span>
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.sheet { color: var(--prune); font-size: 11pt; line-height: 1.4; }
.sheet p { max-width: none; }
.title { font-size: 19pt; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; }
.details { margin-top: 2pt; font-size: 13pt; }
.details::first-letter { text-transform: uppercase; }
.by { margin-top: 3pt; }
.note { margin-top: 7pt; padding: 5pt 9pt; border-left: 3pt solid var(--rose); }
.block { break-inside: avoid; padding-top: 4pt; }
.loose { break-inside: auto; }
.part { break-after: avoid; margin-top: 8pt; padding-bottom: 2pt; font-size: 12.5pt; font-weight: 600; line-height: 1.25; letter-spacing: 0; border-bottom: 1.5pt solid var(--rose-clair); margin-bottom: 4pt; }
strong { font-weight: 600; }
.words { display: block; white-space: pre-wrap; }
.box { display: inline-block; width: 10pt; height: 10pt; margin-right: 6pt; vertical-align: -1pt; border: 1.25pt solid var(--prune); }
.done { box-shadow: inset 0 0 0 1.75pt var(--craie, #fff), inset 0 0 0 10pt var(--prune); }
@media print { .note, .part, .box { print-color-adjust: exact; } }
</style>
