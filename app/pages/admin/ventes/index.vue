<script setup lang="ts">
import { formatDate } from '#shared/utils/zones'
import { SALE_STATES } from '#shared/utils/sales'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const STATES = ['todo', ...SALE_STATES] as const
const state = useFilter('etat', STATES), page = usePageNumber()
const { data, error } = await useFetch('/api/admin/sales', { query: computed(() => ({ state: state.value || undefined, page: page.value - 1 })) })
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
      <UiTabs
        :label="t('admin.sales.filter')"
        :tabs="(['', ...STATES] as const).map(item => ({ to: { query: { etat: item || undefined } }, label: t(item ? `admin.sales.states.${item}` : 'admin.sales.all'), current: state === item }))"
      />
    </template>
    <div>
      <UiEmpty
        v-if="!list.sales.length"
        icon="sales"
        :title="t('admin.sales.none')"
        :text="state ? undefined : t('admin.sales.noneText')"
      />
      <table
        v-else
        class="stack"
      >
        <thead>
          <tr>
            <th
              v-for="key in (['client', 'offer', 'price', 'state', 'sent'] as const)"
              :key="key"
              scope="col"
              :class="{ num: key === 'price' }"
            >
              {{ t(`admin.sales.columns.${key}`) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="sale in list.sales"
            :key="sale.id"
          >
            <th scope="row">
              <NuxtLink
                class="lien"
                :to="`/admin/ventes/${sale.id}`"
              >
                {{ sale.client ?? t('admin.sales.gone') }}
              </NuxtLink>
            </th>
            <td :data-label="t('admin.sales.columns.offer')">
              {{ sale.offer }}
            </td>
            <td
              class="num"
              :data-label="t('admin.sales.columns.price')"
            >
              {{ formatPrice({ amount: sale.totalCents, currency: sale.currency }) }}
            </td>
            <td :data-label="t('admin.sales.columns.state')">
              <AdminSaleTag
                :state="sale.state"
                :attention="sale.attention"
                :received="sale.receivedCents"
                :refunded="sale.refundedCents"
                :total="sale.totalCents"
              />
              <span
                v-if="sale.isPaused"
                class="s"
              >{{ t('admin.sales.paused') }}</span>
            </td>
            <td :data-label="t('admin.sales.columns.sent')">
              {{ t('admin.sales.sentOn', { doula: sale.callDoula, day: formatDate(Date.parse(sale.createdAt), 'Europe/Zurich') }) }}
            </td>
          </tr>
        </tbody>
      </table>
      <UiPages
        v-model="page"
        :has-more="list.hasMore"
      />
    </div>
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
form { display: grid; gap: 1rem; max-width: 26rem; }
</style>
