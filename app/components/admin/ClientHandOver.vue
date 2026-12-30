<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import { formatDay, formatMoment, formatTime, getLocalDay } from '#shared/utils/zones'

/** Confie une cliente à une autre doula. Chacun de ses rendez-vous à venir est gardé, déplacé ou annulé, avant de confirmer. */
const { id, options } = defineProps<{ id: string, label: string, options: { id: string, firstName: string, twin?: string, fit: 'free' | 'outside' | 'busy', clashes: number }[] }>()
const emit = defineEmits<{ done: [], stale: [] }>()
const { t } = useI18n()
const field = useId()
type Plan = InternalApi['/api/admin/clients/appointments']['get']
const doulaId = ref(''), error = ref(''), failed = ref(false)
const plan = shallowRef<Plan | null>(null)
const choices = ref<Record<string, string>>({})
const { pending, problem, minutes, send } = useAuthRequest()

async function load() {
  const doula = doulaId.value
  plan.value = null
  error.value = ''
  failed.value = false
  if (!doula) return
  try {
    const found = await $fetch<Plan>('/api/admin/clients/appointments', { query: { id, doulaId: doula }, retry: 0, timeout: 15_000 })
    if (doula !== doulaId.value) return
    choices.value = Object.fromEntries(found.appointments.map(item => [item.id, item.isFree ? 'keep' : '']))
    plan.value = found
  }
  catch {
    failed.value = doula === doulaId.value
  }
}
watch(doulaId, load)
const when = (date: string) => formatMoment(Date.parse(date), plan.value!.timezone)
/** Heures libres de la nouvelle doula, rangées par jour. */
const days = computed(() => {
  const groups = new Map<string, { name: string, slots: { at: string, label: string }[] }>()
  for (const at of plan.value?.slots ?? []) {
    const time = Date.parse(at), zone = plan.value!.timezone, day = getLocalDay(time, zone)
    if (!groups.has(day)) groups.set(day, { name: formatDay(time, zone), slots: [] })
    groups.get(day)!.slots.push({ at, label: formatTime(time, zone) })
  }
  return [...groups.values()]
})
async function submit() {
  if (!doulaId.value) return error.value = t('admin.pickError')
  if (!plan.value) return
  const open = plan.value.appointments.find(item => !choices.value[item.id])
  if (open) return error.value = t('admin.handOverPlan.clash', { when: when(open.startsAt) })
  if (await send('/api/admin/clients/reassign', { id, doulaId: doulaId.value, appointments: plan.value.appointments.map(item => ({ id: item.id, to: choices.value[item.id] })) })) return emit('done')
  if (problem.value === 'taken' || problem.value === 'changed') await load()
  if (problem.value === 'expired') emit('stale')
}
</script>

<template>
  <p v-if="!options.some(({ fit }) => fit !== 'busy')">
    {{ t('admin.nobodyFree') }}
  </p>
  <form
    v-else
    novalidate
    @submit.prevent="submit"
  >
    <AdminDoulaSelect
      v-model="doulaId"
      :label="label"
      :options="options"
    />
    <p
      v-if="doulaId && !plan && !failed"
      role="status"
    >
      {{ t('admin.handOverPlan.loading') }}
    </p>
    <p
      v-if="failed"
      class="notice"
      role="alert"
    >
      {{ t('account.problem.unavailable') }} <button
        class="lien"
        type="button"
        @click="load"
      >
        {{ t('agenda.retry') }}
      </button>
    </p>
    <template v-if="plan">
      <div
        v-for="item in plan.appointments"
        :key="item.id"
        class="field"
      >
        <label :for="`${field}-${item.id}`">{{ t('admin.handOverPlan.for', { when: when(item.startsAt) }) }}</label>
        <select
          :id="`${field}-${item.id}`"
          v-model="choices[item.id]"
          @change="error = ''"
        >
          <option
            value="keep"
            :disabled="!item.isFree"
          >
            {{ t(item.isFree ? 'admin.handOverPlan.keep' : 'admin.handOverPlan.busy') }}
          </option>
          <option
            v-if="!item.isFree"
            value=""
          >
            {{ t('admin.pick') }}
          </option>
          <option value="cancel">
            {{ t('admin.handOverPlan.cancel') }}
          </option>
          <optgroup
            v-for="day in days"
            :key="day.name"
            :label="day.name"
          >
            <option
              v-for="slot in day.slots"
              :key="slot.at"
              :value="slot.at"
            >
              {{ day.name }}, {{ slot.label }}
            </option>
          </optgroup>
        </select>
      </div>
    </template>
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
    <button
      class="btn"
      :aria-disabled="pending || (Boolean(doulaId) && !plan)"
    >
      {{ pending ? t('account.saving') : t('admin.handOver') }}
    </button>
  </form>
</template>

<style scoped>
form { display: grid; gap: 1rem; }
.field { max-width: 30rem; }
.btn { justify-self: start; min-width: 12rem; }
.notice { margin: 0; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
