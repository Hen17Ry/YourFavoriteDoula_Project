<script setup lang="ts">
/** Page d'avant, page d'après. Rien quand tout tient sur une page. */
const page = defineModel<number>({ required: true })
defineProps<{ hasMore: boolean }>()
const { t } = useI18n()
</script>

<template>
  <nav
    v-if="page > 1 || hasMore"
    class="actions"
    :aria-label="t('ui.pages')"
  >
    <button
      v-if="page > 1"
      class="btn line small"
      type="button"
      @click="page--"
    >
      {{ t('ui.previous') }}
    </button>
    <button
      v-if="hasMore"
      class="btn line small"
      type="button"
      @click="page++"
    >
      {{ t('ui.next') }}
    </button>
  </nav>
</template>

<style scoped>
.actions { margin-top: 1.25rem; }
</style>
