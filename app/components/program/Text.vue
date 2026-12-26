<script setup lang="ts">
import type { TextBlock } from '#shared/utils/program'

/** Du texte simple, posé par Vue : une balise écrite dans un module s'affiche telle quelle. */
defineProps<{ blocks: TextBlock[] }>()
</script>

<template>
  <div class="text">
    <template
      v-for="(block, index) in blocks"
      :key="index"
    >
      <p v-if="block.kind === 'text'">
        {{ block.text }}
      </p>
      <ul v-else>
        <li
          v-for="(item, n) in block.items"
          :key="n"
        >
          {{ item }}
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.text { font-size: 1.25rem; line-height: 1.65; }
.text > * + * { margin-top: 1rem; }
.facade .text :is(p, li) { max-width: 32em; }
li { position: relative; padding-left: 1.5rem; }
li + li { margin-top: .5rem; }
li::before { content: ''; position: absolute; top: .62em; left: .125rem; width: .5rem; height: .5rem; background: var(--rose); }
</style>
