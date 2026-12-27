<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { Body, Field } from '#shared/utils/content-fields'

/** Ce qui change entre deux versions, champ par champ. « del » et « ins » se lisent aussi sans la couleur. */
const { fields, before, after } = defineProps<{ fields: readonly Field[], before: Body, after: Body }>()
const changes = computed(() => listChanges(fields, before, after, getOption))
</script>

<template>
  <div class="diff">
    <p v-if="!changes.length">
      {{ text.diff.same }}
    </p>
    <template v-else>
      <p class="small">
        {{ text.diff.legend }}
      </p>
      <section
        v-for="{ field, pieces } in changes"
        :key="field.name"
      >
        <h4>{{ getFieldWords(field.name).label }}</h4>
        <p class="words">
          <template
            v-for="(piece, index) in pieces"
            :key="index"
          >
            <del v-if="piece.kind === 'removed'"><span class="cache">{{ text.diff.removed }} : </span>{{ piece.text }}</del><ins v-else-if="piece.kind === 'added'"><span class="cache">{{ text.diff.added }} : </span>{{ piece.text }}</ins><template v-else>
              {{ piece.text }}
            </template>
          </template>
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
section { margin-top: 1rem; }
h4 { margin: 0; font-size: 1.0625rem; font-weight: 600; }
.small { font-size: 1rem; }
.words { max-height: 26rem; margin-top: .25rem; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
del { background: var(--rose-clair); text-decoration: line-through; }
del + ins { margin-left: .25em; }
ins { background: var(--sauge); text-decoration: underline; text-underline-offset: 3px; }
</style>
