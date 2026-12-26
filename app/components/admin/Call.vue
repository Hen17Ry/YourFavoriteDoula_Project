<script setup lang="ts">
/** Ce qu'on peut faire d'un appel à venir : le confier à une autre doula, ou l'annuler. */
const { id } = defineProps<{ id: string }>()
const emit = defineEmits<{ done: [message: string] }>()
const { t } = useI18n()
const { data, status, refresh } = useFetch('/api/admin/calls/options', { query: { id }, lazy: true, server: false, key: `options-${id}` })
const { pending, problem, minutes, send } = useAuthRequest()
const cancelling = ref(false)
async function cancel() {
  if (await send('/api/admin/calls/cancel', { id })) emit('done', t('admin.calls.cancelled'))
}
</script>

<template>
  <p
    v-if="status === 'error'"
    class="notice"
    role="alert"
  >
    {{ t('admin.problem.changed') }}
  </p>
  <p
    v-else-if="!data"
    role="status"
  >
    {{ t('admin.calls.loading') }}
  </p>
  <AdminHandOver
    v-else
    :id="id"
    :label="t('admin.calls.other')"
    :options="data.options"
    @done="emit('done', t('admin.calls.reassigned'))"
    @stale="refresh()"
  />
  <!-- Jamais pendant le chargement : la liste, en arrivant, le déplacerait sous le doigt -->
  <button
    v-if="!cancelling && (data || status === 'error')"
    class="lien"
    type="button"
    @click="cancelling = true"
  >
    {{ t('doula.calls.cancel') }}
  </button>
  <form
    v-else-if="cancelling"
    @submit.prevent="cancel"
  >
    <p>{{ t('admin.calls.cancelText') }}</p>
    <AdminNotice
      :problem="problem"
      :minutes="minutes"
    />
    <AccountActions
      :label="t('admin.calls.cancelSubmit')"
      :pending="pending"
      :back="t('doula.calls.keep')"
      @cancel="cancelling = false"
    />
  </form>
</template>

<style scoped>
.lien { margin-top: .75rem; }
</style>
