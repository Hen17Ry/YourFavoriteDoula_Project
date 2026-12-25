<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const PERIODS = ['upcoming', 'past'] as const
const STATUSES = ['BOOKED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const
const period = ref<typeof PERIODS[number]>('upcoming'), doulaId = ref(''), state = ref(''), page = ref(1)
const query = computed(() => ({ period: period.value, doulaId: doulaId.value || undefined, status: state.value || undefined, page: page.value }))
// Un nouveau filtre repart de la première page, en une seule demande
watch([period, doulaId, state], () => {
  page.value = 1
}, { flush: 'sync' })
const { data, error, refresh } = await useFetch('/api/admin/calls', { query })
const list = useKept(data, error)

const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
watch(query, () => {
  open.value = null
})
async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
}
</script>

<template>
  <AdminPage
    :title="t('admin.calls.title')"
    :lead="t('admin.calls.zone', { city: getZoneCity(list.timezone) })"
  >
    <template #before>
      <div class="filters">
        <div class="field">
          <label for="period">{{ t('admin.calls.period') }}</label>
          <select
            id="period"
            v-model="period"
          >
            <option
              v-for="item in PERIODS"
              :key="item"
              :value="item"
            >
              {{ t(`doula.calls.${item}`) }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="doula">{{ t('admin.doula') }}</label>
          <select
            id="doula"
            v-model="doulaId"
          >
            <option value="">
              {{ t('admin.calls.all') }}
            </option>
            <option
              v-for="doula in list.doulas"
              :key="doula.id"
              :value="doula.id"
            >
              {{ doula.firstName }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="state">{{ t('admin.calls.state') }}</label>
          <select
            id="state"
            v-model="state"
          >
            <option value="">
              {{ t('admin.calls.any') }}
            </option>
            <option
              v-for="item in STATUSES"
              :key="item"
              :value="item"
            >
              {{ t(`admin.calls.states.${item}`) }}
            </option>
          </select>
        </div>
      </div>
      <p
        v-if="error"
        class="notice"
        role="alert"
      >
        {{ t('admin.calls.failed') }}
      </p>
    </template>
    <AccountPanel
      :title="t(`doula.calls.${period}`)"
      :status="status"
    >
      <p
        v-if="!list.calls.length"
        class="empty"
      >
        {{ t('admin.calls.none') }}
      </p>
      <AccountRow
        v-for="call in list.calls"
        :key="call.id"
        :name="call.id"
        :label="formatMoment(Date.parse(call.startsAt), list.timezone)"
        :action="call.canChange ? t('admin.calls.change') : ''"
      >
        <template #value>
          <p>{{ call.firstName }}, {{ t(call.channel === 'PHONE' ? 'doula.calls.phone' : 'doula.calls.video').toLowerCase() }}, {{ t('admin.calls.with', { name: call.doula.firstName }) }}</p>
          <p
            v-if="!call.canChange || call.status !== 'BOOKED'"
            class="tag"
            :class="call.status"
          >
            {{ t(`admin.calls.states.${call.status}`) }}
          </p>
        </template>
        <AdminCall
          :id="call.id"
          @done="finish"
        />
      </AccountRow>
      <div
        v-if="page > 1 || list.hasMore"
        class="pages"
      >
        <button
          v-if="page > 1"
          class="lien"
          type="button"
          @click="page--"
        >
          {{ t('admin.calls.previous') }}
        </button>
        <button
          v-if="list.hasMore"
          class="lien"
          type="button"
          @click="page++"
        >
          {{ t('admin.calls.next') }}
        </button>
      </div>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .75rem 1.25rem; max-width: 60rem; margin-top: 1.25rem; }
.notice { margin: 1rem 0 0; }
.empty { padding: 1rem 0 1.5rem; }
.tag { width: fit-content; margin-top: .25rem; padding: 0 .5rem; font-weight: 600; background: var(--rose-peche); }
.tag.COMPLETED { background: var(--sauge); }
.tag.BOOKED { background: var(--beurre); }
.pages { display: flex; gap: 1.75rem; padding: 1rem 0; border-top: 2px solid var(--rose-clair); }
</style>
