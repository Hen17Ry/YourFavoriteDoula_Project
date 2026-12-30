<script setup lang="ts">
import { formatDate, formatMoment } from '#shared/utils/zones'
import { splitAmount } from '#shared/utils/sales'

/** Choisir une offre après son appel. Aucun prix à saisir : ils viennent de la base. */
const { callId, firstName, timezone, self } = defineProps<{ callId: string, firstName: string, timezone: string, self: string }>()
const emit = defineEmits<{ done: [], cancel: [], stale: [] }>()
const { t, te } = useI18n()
const { data, error, refresh } = useFetch('/api/doula/sales/options', { lazy: true, server: false })
const { pending, problem, minutes, send } = useAuthRequest()

const offerId = ref(''), cohortId = ref(''), installments = ref<1 | 3>(1)
const wrong = ref(false)
const offer = computed(() => data.value?.offers.find(({ id }) => id === offerId.value))
const cohorts = computed(() => data.value?.cohorts.filter(cohort => cohort.offerId === offerId.value) ?? [])
const price = (amount: number) => formatPrice({ amount, currency: offer.value!.currency })
watch(offerId, () => {
  cohortId.value = ''
})
watch([offerId, cohortId], () => {
  wrong.value = false
  problem.value = null
})
const refusal = computed(() => problem.value && te(`doula.proposal.refused.${problem.value}`) ? t(`doula.proposal.refused.${problem.value}`) : '')

const form = useTemplateRef('form')
async function submit() {
  wrong.value = !offer.value || (offer.value.type === 'GROUP' && !cohortId.value)
  if (wrong.value) return form.value?.querySelector<HTMLElement>(offer.value ? '[name="cohort"]' : '[name="offer"]')?.focus()
  if (await send('/api/doula/sales/send', { callId, offerId: offerId.value, cohortId: cohortId.value || null, installments: installments.value })) return emit('done')
  if (problem.value === 'already') return emit('stale')
  if (refusal.value) await refresh()
}
</script>

<template>
  <p
    v-if="!data"
    role="status"
  >
    {{ t(error ? 'account.problem.unavailable' : 'doula.proposal.loading') }}
  </p>
  <p v-else-if="!data.offers.length">
    {{ t('doula.proposal.none') }}
  </p>
  <form
    v-else
    ref="form"
    novalidate
    @submit.prevent="submit"
  >
    <fieldset>
      <legend>{{ t('doula.proposal.offer', { name: firstName }) }}</legend>
      <label
        v-for="item in data.offers"
        :key="item.id"
        class="choice"
      >
        <input
          v-model="offerId"
          type="radio"
          name="offer"
          :value="item.id"
          aria-describedby="proposal-error"
        >
        <span>{{ item.name }}<strong>{{ formatPrice({ amount: item.priceCents, currency: item.currency }) }}</strong></span>
      </label>
    </fieldset>
    <fieldset v-if="offer?.type === 'GROUP'">
      <legend>{{ t('doula.proposal.cohort') }}</legend>
      <p v-if="!cohorts.length">
        {{ t('doula.proposal.noCohort') }}
      </p>
      <label
        v-for="cohort in cohorts"
        :key="cohort.id"
        class="choice"
      >
        <input
          v-model="cohortId"
          type="radio"
          name="cohort"
          :value="cohort.id"
          aria-describedby="proposal-error"
        >
        <span>{{ t('doula.proposal.dates', { start: formatMoment(Date.parse(cohort.startsAt), timezone), end: formatDate(Date.parse(cohort.endsAt), timezone) }) }}<small>{{ t('doula.proposal.with', { doula: cohort.doula }) }} {{ t('doula.proposal.places', { n: cohort.places }, cohort.places) }}</small></span>
      </label>
    </fieldset>
    <fieldset v-if="offer">
      <legend>{{ t('doula.proposal.payment') }}</legend>
      <label
        v-for="n in ([1, 3] as const)"
        :key="n"
        class="choice"
      >
        <input
          v-model="installments"
          type="radio"
          name="installments"
          :value="n"
        >
        <span>{{ n === 1 ? t('doula.proposal.once', { price: price(offer.priceCents) }) : t('doula.proposal.thrice', { list: splitAmount(offer.priceCents, 3).map(price).join(' + ') }) }}</span>
      </label>
    </fieldset>
    <p v-if="offer">
      {{ offer.type === 'GROUP' ? t('doula.proposal.followGroup') : t('doula.proposal.followSolo', { doula: self }) }}
    </p>
    <p
      id="proposal-error"
      class="problem"
      role="alert"
    >
      {{ wrong ? t(offer ? 'doula.proposal.pickCohort' : 'doula.proposal.pickOffer') : refusal }}
    </p>
    <AccountNotice
      v-if="!refusal"
      :problem="problem"
      :minutes="minutes"
    />
    <AccountActions
      :label="t('doula.proposal.submit')"
      :pending="pending"
      @cancel="$emit('cancel')"
    />
  </form>
</template>

<style scoped>
form { display: grid; gap: 1.25rem; }
fieldset { display: grid; gap: .5rem; min-width: 0; margin: 0; padding: 0; border: 0; }
legend { margin-bottom: .5rem; font-weight: 600; }
.choice { display: flex; gap: .75rem; align-items: center; min-height: 3.25rem; padding: .75rem 1rem; background: var(--craie); border: 1.5px solid var(--bord-doux); border-radius: 15px; cursor: pointer; }
.choice:hover { border-color: var(--encre); }
.choice:has(:checked) { background: var(--rose-peche); border-color: var(--action); }
.choice input { flex: none; width: 1.375rem; height: 1.375rem; margin: 0; accent-color: var(--action); }
.choice span { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; flex: 1; min-width: 0; }
.choice span::first-letter { text-transform: uppercase; }
.choice span:has(small) { display: block; }
small { display: block; font-size: .9375rem; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
