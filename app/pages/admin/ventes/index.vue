<script setup lang="ts">
import { formatDate } from '#shared/utils/zones'
import { SALE_STATES } from '#shared/utils/sales'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const route = useRoute()
const STATES = ['todo', ...SALE_STATES] as const
type State = typeof STATES[number] | ''
const state = ref<State>(STATES.find(item => item === route.query.etat) ?? '')
const page = ref(0)
watch(state, () => {
  page.value = 0
}, { flush: 'sync' })
const { data, error } = await useFetch('/api/admin/sales', { query: computed(() => ({ state: state.value || undefined, page: page.value })) })
const list = useKept(data, error)

const frame = useTemplateRef('frame')
const { pending, problem, minutes, send } = useAuthRequest(() => frame.value!.confirmIdentity())
const today = new Date().toISOString().slice(0, 10)
const range = reactive({ from: `${today.slice(0, 4)}-01-01`, to: today })
const open = ref<string | null>(null)
provide(openRowKey, open)
const exported = useStatusOf(open)
async function download() {
  const csv = await send<string>('/api/admin/sales/export', { ...range })
  if (csv === null) return
  // La marque UTF-8 du début se perd à la lecture : Excel en a besoin
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv.replace(/^\uFEFF/, '')}`], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: `releve-${range.from}-${range.to}.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  open.value = null
  await nextTick()
  exported.value = t('admin.sales.exported')
}
</script>

<template>
  <AdminPage
    ref="frame"
    :title="t('admin.sales.title')"
    :lead="t('admin.sales.lead')"
  >
    <template #before>
      <fieldset class="filters">
        <legend class="cache">
          {{ t('admin.sales.filter') }}
        </legend>
        <label
          v-for="item in (['', ...STATES] as const)"
          :key="item"
        >
          <input
            v-model="state"
            class="cache"
            type="radio"
            name="state"
            :value="item"
          >
          <span>{{ t(item ? `admin.sales.states.${item}` : 'admin.sales.all') }}</span>
        </label>
      </fieldset>
    </template>
    <AccountPanel :title="t(state ? `admin.sales.states.${state}` : 'admin.sales.all')">
      <p v-if="!list.sales.length">
        {{ t('admin.sales.none') }}
      </p>
      <ul v-else>
        <li
          v-for="sale in list.sales"
          :key="sale.id"
        >
          <NuxtLink :to="`/admin/ventes/${sale.id}`">
            <strong>{{ sale.client ?? t('admin.sales.gone') }}</strong>
            <span>{{ sale.offer }}, {{ formatPrice({ amount: sale.totalCents, currency: sale.currency }) }}</span>
            <span>{{ t('admin.sales.sentOn', { doula: sale.callDoula, day: formatDate(Date.parse(sale.createdAt), 'Europe/Zurich') }) }}</span>
          </NuxtLink>
          <span v-if="sale.isPaused">{{ t('admin.sales.paused') }}</span>
          <AdminSaleTag
            :state="sale.state"
            :attention="sale.attention"
            :received="sale.receivedCents"
            :refunded="sale.refundedCents"
          />
        </li>
      </ul>
      <div
        v-if="page || list.hasMore"
        class="pages"
      >
        <button
          v-if="page"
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
    <AccountPanel
      :title="t('admin.sales.accounting')"
      :status="exported"
    >
      <AccountRow
        name="export"
        :label="t('admin.sales.export')"
        :value="t('admin.sales.exportText')"
        :action="t('admin.sales.choose')"
      >
        <form @submit.prevent="download">
          <div
            v-for="key in (['from', 'to'] as const)"
            :key="key"
            class="field"
          >
            <label :for="key">{{ t(`admin.sales.${key}`) }}</label>
            <input
              :id="key"
              v-model="range[key]"
              type="date"
              required
            >
          </div>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.download')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.filters { display: flex; flex-wrap: wrap; gap: .5rem; min-width: 0; margin: 1.25rem 0 0; padding: 0; border: 0; }
.filters label { cursor: pointer; }
.filters span { display: grid; place-content: center; min-height: 2.75rem; padding: 0 .875rem; font-weight: 600; background: var(--craie); border: 2px solid var(--action); }
.filters :checked + span { background: var(--action); color: var(--craie); }
.filters :focus-visible + span { outline: 3px solid var(--encre); outline-offset: 3px; }
ul { margin-top: .75rem; }
li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem 1.25rem; padding: .75rem 0; }
li + li { border-top: 2px solid var(--rose-clair); }
li a { display: grid; flex: 1 1 15rem; min-width: 0; }
li strong { text-decoration: underline; text-underline-offset: 5px; }
.pages { display: flex; gap: 1.75rem; padding: 1rem 0; border-top: 2px solid var(--rose-clair); }
form { display: grid; gap: 1rem; max-width: 26rem; }
</style>
