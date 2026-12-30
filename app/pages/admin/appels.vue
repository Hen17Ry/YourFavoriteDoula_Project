<script setup lang="ts">
import type { Ref } from 'vue'
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const PERIODS = ['upcoming', 'past'] as const
const STATUSES = ['BOOKED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const
const period = useFilter('periode', PERIODS, 'upcoming') as Ref<typeof PERIODS[number]>, state = useFilter('etat', STATUSES), page = usePageNumber()
/** Le numéro d'une doula, jamais son prénom. */
const doulaId = useFilter('doula', /^[\da-f-]{36}$/)
const query = computed(() => ({ period: period.value, doulaId: doulaId.value || undefined, status: state.value || undefined, page: page.value }))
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
      <UiPages
        v-model="page"
        :has-more="list.hasMore"
      />
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.filters { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: .75rem 1.25rem; max-width: 46rem; margin-bottom: 1.75rem; }
.notice { margin: 0 0 1rem; }
.empty { padding: .5rem 0; color: var(--gris); }
.tag { margin-top: .25rem; background: var(--trait); }
.tag.COMPLETED { background: var(--sauge); }
.tag.BOOKED { background: var(--beurre); }
</style>
