<script setup lang="ts">
import type { TextBlock } from '#shared/utils/program'

/** Du texte simple, posé par Vue : une balise écrite dans un module s'affiche telle quelle. */
defineProps<{ blocks: TextBlock[] }>()
</script>

<template>
  <ContentBlocks
    class="text"
    :blocks="blocks"
  />
</template>

<style scoped>
.text { font-size: 1.125rem; line-height: 1.7; }
.facade .text :deep(:is(p, li)) { max-width: 36em; }
</style>
