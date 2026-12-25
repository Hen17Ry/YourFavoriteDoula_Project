<script setup lang="ts">
import type { ContentKey } from '~/composables/useContent'
import { getContentStatus } from '#shared/utils/content'

/** Signale, en développement seulement, un contenu qui manque ou qui n'est pas relu. */
const { of, tag = 'span' } = defineProps<{ of: ContentKey, tag?: 'span' | 'p' }>()
const entry = getContent(of)
const visible = import.meta.dev && getContentStatus(entry) !== 'ready'
</script>

<template>
  <component
    :is="tag"
    v-if="visible"
    class="valider"
  >
    {{ entry.note }}
  </component>
</template>
