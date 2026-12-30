<script setup lang="ts">
import { offerSchema, parsePrice } from '#shared/utils/admin'

const { offer } = defineProps<{ offer: { id: string, priceCents: number, currency: string, includedAppointments: number, accessMonths: number, isActive: boolean } }>()
const emit = defineEmits<{ done: [], cancel: [] }>()
const { t } = useI18n()
const id = useId()
const draft = reactive({ price: (offer.priceCents / 100).toFixed(offer.priceCents % 100 ? 2 : 0).replace('.', ','), includedAppointments: String(offer.includedAppointments), accessMonths: String(offer.accessMonths), isActive: offer.isActive })
const FIELDS = { price: 'decimal', includedAppointments: 'numeric', accessMonths: 'numeric' } as const
const errors = reactive({ price: '', includedAppointments: '', accessMonths: '' })
const form = useTemplateRef('form')
const { pending, problem, minutes, send } = useAuthRequest()
async function submit() {
  const toNumber = (value: string) => /^\d{1,3}$/.test(value.trim()) ? Number(value) : NaN
  const values = { priceCents: parsePrice(draft.price) ?? NaN, includedAppointments: toNumber(draft.includedAppointments), accessMonths: toNumber(draft.accessMonths), isActive: draft.isActive }
  const wrong = new Set(offerSchema.safeParse(values).error?.issues.map(({ path }) => path[0]))
  errors.price = wrong.has('priceCents') ? t('admin.offers.priceError') : ''
  errors.includedAppointments = wrong.has('includedAppointments') ? t('admin.offers.includedAppointmentsError') : ''
  errors.accessMonths = wrong.has('accessMonths') ? t('admin.offers.accessMonthsError') : ''
  await nextTick()
  if (wrong.size) return form.value?.querySelector<HTMLElement>('[aria-invalid]')?.focus()
  if (await send('/api/admin/offers', { ...values, id: offer.id }, 'PUT')) emit('done')
}
</script>

<template>
  <form
    ref="form"
    novalidate
    @submit.prevent="submit"
  >
    <p>{{ t('admin.offers.next') }}</p>
    <div
      v-for="(mode, field) in FIELDS"
      :key="field"
      class="field"
    >
      <label :for="`${id}-${field}`">{{ t(`admin.offers.${field}`, { currency: offer.currency }) }}</label>
      <input
        :id="`${id}-${field}`"
        v-model="draft[field]"
        type="text"
        :inputmode="mode"
        autocomplete="off"
        required
        :aria-invalid="errors[field] ? 'true' : undefined"
        :aria-describedby="`${id}-${field}-error`"
        @input="errors[field] = ''"
      >
      <p
        :id="`${id}-${field}-error`"
        class="problem"
        role="alert"
      >
        {{ errors[field] }}
      </p>
    </div>
    <label class="check">
      <input
        v-model="draft.isActive"
        type="checkbox"
      >
      <span>{{ t('admin.offers.isActive') }}</span>
    </label>
    <AdminNotice
      :problem="problem"
      :minutes="minutes"
    />
    <AccountActions
      :label="t('account.save')"
      :pending="pending"
      @cancel="emit('cancel')"
    />
  </form>
</template>

<style scoped>
form { display: grid; gap: 1rem; }
.field { max-width: 20rem; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
