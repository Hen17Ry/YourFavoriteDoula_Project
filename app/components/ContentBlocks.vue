<script setup lang="ts">
import type { Block } from '#shared/utils/blocks'
import { isSafeHref } from '#shared/utils/blocks'

/** Le texte d'un contenu, bloc par bloc, posé par Vue : une balise écrite dans un texte s'affiche telle quelle. */
const { blocks, level = 2 } = defineProps<{ blocks: Block[], level?: 2 | 3 }>()
defineSlots<{ auto: (props: { part: string }) => unknown }>()
const isOutside = (href: string) => href.startsWith('https:')
</script>

<template>
  <div class="blocks">
    <template
      v-for="(block, index) in blocks"
      :key="index"
    >
      <component
        :is="`h${level}`"
        v-if="block.kind === 'title'"
      >
        {{ block.text }}
      </component>
      <p v-else-if="block.kind === 'text'">
        {{ block.text }}
      </p>
      <p
        v-else-if="block.kind === 'box'"
        class="box"
      >
        {{ block.text }}
      </p>
      <ul v-else-if="block.kind === 'list'">
        <li
          v-for="(item, n) in block.items"
          :key="n"
        >
          {{ item }}
        </li>
      </ul>
      <!-- Vérifié encore une fois ici : une adresse dangereuse déjà enregistrée ne devient jamais un lien -->
      <p v-else-if="block.kind === 'link'">
        <a
          v-if="isSafeHref(block.href)"
          class="lien"
          :href="block.href"
          :rel="isOutside(block.href) ? 'noopener noreferrer' : undefined"
        >{{ block.text }}</a>
        <template v-else>
          {{ block.text }}
        </template>
      </p>
      <slot
        v-else
        name="auto"
        :part="block.name"
      />
    </template>
  </div>
</template>

<style scoped>
.blocks > :deep(* + *) { margin-top: 1rem; }
.blocks > :is(h2, h3) { margin-top: 2.5rem; font-weight: 600; letter-spacing: -.01em; line-height: 1.2; }
h2 { font-size: 1.75rem; }
h3 { font-size: 1.375rem; }
.blocks > :is(h2, h3):first-child { margin-top: 0; }
/* Un encadré : la pierre d'un appui de fenêtre, pas une carte */
.box { padding: 1.25rem 1.5rem; background: var(--beurre); border-left: 6px solid var(--rose); font-weight: 500; }
li { position: relative; padding-left: 1.5rem; }
li + li { margin-top: .5rem; }
li::before { content: ''; position: absolute; top: .62em; left: .125rem; width: .5rem; height: .5rem; background: var(--rose); }
</style>
