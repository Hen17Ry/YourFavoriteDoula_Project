<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import type { NoteState } from '~/composables/useNotebookSave'

/** L'état d'enregistrement, toujours visible. Un lecteur d'écran n'entend que les problèmes, puis leur fin. */
const { state } = defineProps<{ state: NoteState }>()
defineEmits<{ retry: [] }>()
const isProblem = computed(() => ['offline', 'failed', 'login', 'held'].includes(state))
const spoken = ref('')
watch(() => state, (value, before) => {
  if (isProblem.value) spoken.value = text.save[value]
  else if (value === 'saved' && spoken.value) spoken.value = text.save.saved
  else if (value === 'waiting' && !['offline', 'failed'].includes(before)) spoken.value = ''
})
</script>

<template>
  <div
    class="saved"
    :class="{ problem: isProblem }"
  >
    <p :data-state="state">
      <span
        v-if="state === 'saved'"
        class="icon icon-done"
        aria-hidden="true"
      />{{ text.save[state] }}
    </p>
    <a
      v-if="state === 'login'"
      class="lien"
      href="/connexion"
      target="_blank"
    >{{ text.save.loginLink }}</a>
    <button
      v-if="state === 'login' || state === 'failed' || state === 'offline'"
      class="lien"
      type="button"
      @click="$emit('retry')"
    >
      {{ text.save.retry }}
    </button>
    <p
      class="cache"
      role="status"
    >
      {{ spoken }}
    </p>
  </div>
</template>

<style scoped>
.saved { position: sticky; z-index: 2; top: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 0 1.5rem; min-height: 2.75rem; padding: .375rem 0; background: var(--fond); }
.saved p:first-child { display: flex; align-items: center; gap: .5rem; font-size: .9375rem; color: var(--gris); }
.saved.problem { padding: .5rem 1rem; background: var(--beurre); border-radius: 12px; }
.saved.problem p:first-child { color: inherit; font-weight: 600; }
</style>
