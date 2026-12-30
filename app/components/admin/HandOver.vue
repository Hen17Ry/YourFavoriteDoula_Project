<script setup lang="ts">
/** Confie un appel à une autre doula. */
const { id, options } = defineProps<{ id: string, label: string, options: { id: string, firstName: string, twin?: string, fit: 'free' | 'outside' | 'busy' }[] }>()
const emit = defineEmits<{ done: [], stale: [] }>()
const { t } = useI18n()
const doulaId = ref('')
const error = ref('')
const { pending, problem, minutes, send } = useAuthRequest()
watch(doulaId, () => error.value = '')
async function submit() {
  error.value = doulaId.value ? '' : t('admin.pickError')
  if (error.value) return
  if (await send('/api/admin/calls/reassign', { id, doulaId: doulaId.value })) emit('done')
  else if (problem.value === 'taken' || problem.value === 'expired') emit('stale')
}
</script>

<template>
  <p v-if="!options.some(({ fit }) => fit !== 'busy')">
    {{ t('admin.nobodyFree') }}
  </p>
  <form
    v-else
    @submit.prevent="submit"
  >
    <AdminDoulaSelect
      v-model="doulaId"
      :label="label"
      :options="options"
    />
    <button
      class="btn"
      :aria-disabled="pending"
    >
      {{ pending ? t('account.saving') : t('admin.handOver') }}
    </button>
    <p
      class="problem"
      role="alert"
    >
      {{ error }}
    </p>
    <AdminNotice
      :problem="problem"
      :minutes="minutes"
    />
  </form>
</template>

<style scoped>
form { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem 1.25rem; }
.field { flex: 1 1 14rem; max-width: 24rem; }
.problem { width: 100%; font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
