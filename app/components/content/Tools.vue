<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

/** Monter, descendre, enlever : les mêmes boutons pour un bloc, une ligne ou une question. */
const { name, index, count, fixed = false } = defineProps<{ name: string, index: number, count: number, fixed?: boolean }>()
const emit = defineEmits<{ move: [step: -1 | 1], remove: [] }>()
const label = (action: string) => text.fields.lineAction.replace('{action}', action).replace('{name}', name)
</script>

<template>
  <div
    v-if="!fixed"
    class="tools"
  >
    <button
      type="button"
      :disabled="index === 0"
      :aria-label="label(text.fields.up)"
      @click="emit('move', -1)"
    >
      <span
        class="icon icon-up"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      :disabled="index === count - 1"
      :aria-label="label(text.fields.down)"
      @click="emit('move', 1)"
    >
      <span
        class="icon icon-down"
        aria-hidden="true"
      />
    </button>
    <button
      type="button"
      :aria-label="label(text.fields.remove)"
      @click="emit('remove')"
    >
      <span
        class="icon icon-remove"
        aria-hidden="true"
      />
    </button>
  </div>
</template>

<style scoped>
.tools { display: flex; flex: none; }
button { display: grid; place-items: center; width: 2.75rem; height: 2.75rem; padding: 0; color: inherit; background: none; border: 0; cursor: pointer; }
button:hover { background: var(--rose-clair); }
button:disabled { opacity: .35; cursor: default; background: none; }
.icon { width: 1.25rem; height: 1.25rem; }
</style>
