<script setup lang="ts">
/** Bouton d'envoi, qui dit qu'il travaille, et sortie sans enregistrer. */
defineProps<{ label: string, pending: boolean, back?: string }>()
defineEmits<{ cancel: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="actions">
    <button
      class="btn"
      :aria-disabled="pending"
    >
      {{ pending ? t('account.saving') : label }}
    </button>
    <button
      class="lien"
      type="button"
      @click="$emit('cancel')"
    >
      {{ back ?? t('account.cancel') }}
    </button>
  </div>
</template>

<style scoped>
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.75rem; margin-top: .5rem; }
.btn { flex: 1 1 14rem; max-width: 24rem; }
</style>
