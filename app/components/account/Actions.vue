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
      :aria-busy="pending"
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
.actions { margin-top: .5rem; }
@media (max-width: 30rem) { .btn { flex: 1 1 100%; } }
</style>
