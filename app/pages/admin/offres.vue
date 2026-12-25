<script setup lang="ts">
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/offers')
const list = useKept(data, error)
const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
async function finish() {
  await refresh()
  open.value = null
  await nextTick()
  status.value = t('account.saved')
}
</script>

<template>
  <AdminPage
    :title="t('admin.offers.title')"
    :lead="t('admin.offers.lead')"
  >
    <AccountPanel
      :title="t('admin.offers.list')"
      :status="status"
    >
      <p v-if="!list.offers.length">
        {{ t('admin.offers.none') }}
      </p>
      <AccountRow
        v-for="offer in list.offers"
        :key="offer.id"
        :name="offer.id"
        :label="offer.name"
        :action="t('account.edit')"
      >
        <template #value>
          <p>{{ t('admin.offers.line', { price: formatPrice({ amount: offer.priceCents, currency: offer.currency }), appointments: t('admin.offers.appointments', { n: offer.includedAppointments }, offer.includedAppointments), months: t('admin.offers.months', { n: offer.accessMonths }) }) }}</p>
          <p
            class="tag"
            :class="{ on: offer.isActive }"
          >
            {{ t(offer.isActive ? 'admin.offers.on' : 'admin.offers.off') }}
          </p>
        </template>
        <AdminOfferForm
          :offer="offer"
          @done="finish"
          @cancel="open = null"
        />
      </AccountRow>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.tag { width: fit-content; margin-top: .25rem; padding: 0 .5rem; font-weight: 600; background: var(--rose-peche); }
.tag.on { background: var(--sauge); }
</style>
