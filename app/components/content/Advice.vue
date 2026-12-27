<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import { getAdvice } from '#shared/utils/content-fields'

/** Des conseils, jamais un blocage. */
const { source, words } = defineProps<{ source: string, words?: [number, number] }>()
const advice = computed(() => getAdvice(source))
const count = computed(() => (words ? text.advice.range.replace('{min}', String(words[0])).replace('{max}', String(words[1])) : text.advice.words).replace('{n}', String(advice.value.words)))
const short = (sentence: string) => sentence.length > 90 ? `${sentence.slice(0, 90)}…` : sentence
</script>

<template>
  <div
    v-if="advice.words"
    class="advice"
  >
    <p>{{ count }}</p>
    <p
      v-for="sentence in advice.longSentences.slice(0, 3)"
      :key="sentence"
    >
      {{ text.advice.long.replace('{sentence}', short(sentence)) }}
    </p>
    <p v-if="advice.hardWords.length">
      {{ text.advice.hard.replace('{words}', advice.hardWords.join(', ')) }}
    </p>
  </div>
</template>

<style scoped>
.advice { margin-top: .375rem; font-size: 1rem; }
p + p { margin-top: .125rem; padding-left: .75rem; border-left: 4px solid var(--rose-clair); }
</style>
