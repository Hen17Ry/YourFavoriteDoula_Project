<script setup lang="ts">
import { formatDate, formatMoment, getZoneCity } from '#shared/utils/zones'
import { REFUND_REASONS } from '#shared/utils/sales'
import { parsePrice } from '#shared/utils/admin'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/sales/detail', { query: { id: String(useRoute().params.id) } })
const kept = useKept(data, error)
const sale = computed(() => kept.value.sale)
const zone = computed(() => kept.value.timezone)
const price = (amount: number) => formatPrice({ amount, currency: sale.value.currency })
const day = (date: string) => formatDate(Date.parse(date), zone.value)

const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
const frame = useTemplateRef('frame')
const { pending, problem, minutes, send } = useAuthRequest(() => frame.value!.confirmIdentity())

const amount = ref(''), reason = ref(''), wrong = ref<'amount' | 'reason' | null>(null)
const code = useTemplateRef('code')
const form = useTemplateRef('form')
watch(open, () => {
  // Rien n'est choisi d'avance, sauf le total : c'est le cas le plus courant
  amount.value = (sale.value.refundableCents / 100).toFixed(2).replace('.', ',')
  reason.value = ''
  wrong.value = null
  problem.value = null
}, { immediate: true })
watch([amount, reason], () => {
  wrong.value = null
})

async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = t(message)
}
async function act(url: 'resend' | 'cancel' | 'resolve', id: string) {
  if (await send(`/api/admin/sales/${url}`, { id })) await finish(`admin.sales.done.${url}`)
  else if (problem.value === 'changed') await refresh()
}
async function cancelUpcoming() {
  if (await send('/api/admin/sales/appointments', { id: sale.value.orderId!, count: sale.value.upcoming.length })) await finish('admin.sales.done.appointments')
  else if (problem.value === 'changed') await refresh()
}
const closeCode = useTemplateRef('closeCode')
async function closeAccess() {
  const factor = closeCode.value!.read()
  if (!factor) return
  if (await send('/api/admin/sales/close-access', { id: sale.value.orderId!, ...factor })) return finish('admin.sales.done.close')
  if (problem.value === 'wrong') {
    problem.value = null
    closeCode.value!.refuse()
  }
  if (problem.value === 'changed') await refresh()
}
const cents = computed(() => parsePrice(amount.value))
async function refund() {
  const isAmountWrong = !cents.value || cents.value > sale.value.refundableCents
  wrong.value = isAmountWrong ? 'amount' : reason.value ? null : 'reason'
  if (wrong.value) {
    await nextTick()
    return form.value?.querySelector<HTMLElement>('[aria-invalid]')?.focus()
  }
  const factor = code.value!.read()
  if (!factor) return
  const result = await send('/api/admin/sales/refund', { id: sale.value.orderId!, amountCents: cents.value, expected: sale.value.refundableCents, reason: reason.value, ...factor })
  if (result) return finish('admin.sales.done.refund')
  if (problem.value === 'wrong') {
    problem.value = null
    code.value!.refuse()
  }
  if (problem.value === 'changed') await refresh()
}
</script>

<template>
  <AdminPage
    ref="frame"
    :title="sale.client ?? t('admin.sales.gone')"
    :lead="`${sale.offer}, ${price(sale.totalCents)}`"
    two
    :back="{ to: '/admin/ventes', label: t('admin.sales.back') }"
  >
    <template #before>
      <p
        v-if="sale.isPaused"
        class="notice"
      >
        {{ t('admin.sales.paused') }}
      </p>
    </template>
    <AccountPanel
      :title="t('admin.sales.sale')"
      :status="status"
    >
      <AdminSaleTag
        :state="sale.state"
        :attention="sale.attention"
        :received="sale.receivedCents"
        :refunded="sale.refundedCents"
        :total="sale.totalCents"
      />
      <p
        v-if="sale.attention"
        class="why"
      >
        {{ t(`admin.sales.attention.${sale.attention}`) }}
      </p>
      <dl>
        <div v-if="sale.number">
          <dt>{{ t('admin.sales.number') }}</dt><dd>{{ sale.number }}</dd>
        </div>
        <div>
          <dt>{{ t('admin.sales.callDoula') }}</dt><dd>{{ sale.callDoula }}</dd>
        </div>
        <div>
          <dt>{{ t('admin.sales.doula') }}</dt><dd>{{ sale.doula }}</dd>
        </div>
        <div v-if="sale.cohort">
          <dt>{{ t('admin.sales.cohort') }}</dt><dd>{{ sale.cohort }}</dd>
        </div>
        <div v-if="sale.access">
          <dt>{{ t('admin.sales.access') }}</dt><dd>{{ t(`admin.sales.accesses.${sale.access}`) }}</dd>
        </div>
        <div v-if="sale.state === 'sent' || sale.state === 'expired'">
          <dt>{{ t('admin.sales.expires') }}</dt><dd>{{ day(sale.expiresAt) }}</dd>
        </div>
      </dl>
      <AccountRow
        v-if="sale.refundableCents && sale.orderId"
        name="refund"
        :label="t('admin.sales.refund')"
        :value="t('admin.sales.refundable', { price: price(sale.refundableCents) })"
        :action="t('admin.sales.refundAction')"
      >
        <form
          ref="form"
          novalidate
          @submit.prevent="refund"
        >
          <p>{{ t('admin.sales.refundText') }}</p>
          <div class="field">
            <label for="amount">{{ t('admin.sales.amount', { currency: sale.currency }) }}</label>
            <input
              id="amount"
              v-model="amount"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              :aria-invalid="wrong === 'amount' ? 'true' : undefined"
              aria-describedby="amount-error"
            >
            <p
              id="amount-error"
              class="error"
              role="alert"
            >
              {{ wrong === 'amount' ? t('admin.sales.amountError', { price: price(sale.refundableCents) }) : '' }}
            </p>
          </div>
          <div class="field">
            <label for="reason">{{ t('admin.sales.reason') }}</label>
            <select
              id="reason"
              v-model="reason"
              :aria-invalid="wrong === 'reason' ? 'true' : undefined"
              aria-describedby="reason-error"
            >
              <option
                value=""
                disabled
              >
                {{ t('admin.sales.pick') }}
              </option>
              <option
                v-for="item in REFUND_REASONS"
                :key="item"
                :value="item"
              >
                {{ t(`admin.sales.reasons.${item}`) }}
              </option>
            </select>
            <p
              id="reason-error"
              class="error"
              role="alert"
            >
              {{ wrong === 'reason' ? t('admin.sales.reasonError') : '' }}
            </p>
          </div>
          <FactorField
            ref="code"
            only-code
          />
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.refundSubmit', { price: price(cents || 0) })"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="sale.canResend"
        name="resend"
        :label="t('admin.sales.resend')"
        :value="t(sale.state === 'expired' ? 'admin.sales.resendExpired' : 'admin.sales.resendText')"
        :action="t('admin.sales.resendAction')"
      >
        <form @submit.prevent="act('resend', sale.id)">
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.resendSubmit')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="sale.canCancel"
        name="cancel"
        :label="t('admin.sales.cancel')"
        :value="t('admin.sales.cancelText')"
        :action="t('admin.sales.cancelAction')"
      >
        <form @submit.prevent="act('cancel', sale.id)">
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.cancelSubmit')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="sale.attention && sale.orderId"
        name="resolve"
        :label="t('admin.sales.resolve')"
        :value="t('admin.sales.resolveText')"
        :action="t('admin.sales.resolveAction')"
      >
        <form @submit.prevent="act('resolve', sale.orderId)">
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.resolveSubmit')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="sale.canClose && sale.orderId"
        name="close"
        :label="t('admin.sales.close')"
        :value="t('admin.sales.closeText')"
        :action="t('admin.sales.closeAction')"
      >
        <form
          novalidate
          @submit.prevent="closeAccess"
        >
          <p>{{ t('admin.sales.closeWarning') }}</p>
          <FactorField
            ref="closeCode"
            only-code
          />
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.closeSubmit')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="sale.upcoming.length && sale.orderId"
        name="upcoming"
        :label="t('admin.sales.upcoming')"
        :value="t('admin.sales.upcomingText', { n: sale.upcoming.length }, sale.upcoming.length)"
        :action="t('admin.sales.upcomingAction')"
      >
        <form @submit.prevent="cancelUpcoming">
          <ul>
            <li
              v-for="item in sale.upcoming"
              :key="item.id"
            >
              <span class="when">{{ formatMoment(Date.parse(item.startsAt), zone) }}</span>
            </li>
          </ul>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.sales.upcomingSubmit', { n: sale.upcoming.length }, sale.upcoming.length)"
            :pending="pending"
            :back="t('admin.stop.later')"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="sale.enrollmentId && sale.access !== 'ENDED'"
        name="doula"
        :label="t('admin.sales.change')"
        :value="t('admin.sales.changeText')"
        :action="t('admin.sales.changeAction')"
      >
        <AdminClientHandOver
          :id="sale.enrollmentId"
          :label="t('admin.sales.changeLabel')"
          :options="kept.doulas.filter(({ firstName }) => firstName !== sale.doula).map(doula => ({ ...doula, fit: 'free' as const, clashes: 0 }))"
          @done="finish('admin.sales.done.change')"
          @stale="refresh()"
        />
      </AccountRow>
      <p v-else-if="sale.cohortId && sale.access && sale.access !== 'ENDED'">
        {{ t('admin.sales.changeGroup') }} <NuxtLink
          class="lien"
          to="/admin/groupes"
        >{{ t('admin.home.seeCohorts') }}</NuxtLink>
      </p>
    </AccountPanel>
    <div class="column">
      <AccountPanel :title="t('admin.sales.payments')">
        <p v-if="!sale.payments.length">
          {{ t('admin.sales.noPayments') }}
        </p>
        <ul>
          <li
            v-for="payment in sale.payments"
            :key="payment.id"
          >
            <span>{{ t('admin.sales.payment', { n: payment.installmentNumber, count: sale.payments.length }) }}, {{ day(payment.paidAt ?? payment.dueAt) }}</span>
            <strong>{{ price(payment.amountCents) }}</strong>
            <span>{{ t(`purchases.payments.${payment.status}`) }}</span>
          </li>
          <li
            v-for="item in sale.refunds"
            :key="item.id"
          >
            <span>{{ t('admin.sales.refunded', { n: item.installmentNumber }) }}, {{ day(item.createdAt) }}</span>
            <strong>{{ price(item.amountCents) }}</strong>
            <span>{{ t(`admin.sales.reasons.${item.reason}`) }}, {{ t(`admin.sales.refunds.${item.status}`) }}</span>
          </li>
        </ul>
      </AccountPanel>
      <AccountPanel
        v-if="sale.disputes.length"
        :title="t('admin.sales.disputes.title')"
      >
        <ul>
          <li
            v-for="item in sale.disputes"
            :key="item.id"
          >
            <span>{{ t('admin.sales.disputes.line', { n: item.installmentNumber }) }}</span>
            <strong>{{ price(item.amountCents) }}</strong>
            <span>{{ t(`admin.sales.disputes.states.${item.status}`) }}<template v-if="item.dueAt && (item.status === 'NEEDS_RESPONSE' || item.status === 'INQUIRY')">. {{ t('admin.sales.disputes.due', { day: formatMoment(Date.parse(item.dueAt), zone) }) }}</template></span>
          </li>
        </ul>
        <p>{{ t('admin.sales.disputes.text') }}</p>
        <a
          class="lien"
          href="https://dashboard.stripe.com/disputes"
          target="_blank"
          rel="noopener noreferrer"
        >{{ t('admin.sales.disputes.link') }}</a>
      </AccountPanel>
      <AccountPanel :title="t('admin.sales.history')">
        <p>{{ t('admin.sales.historyText', { city: getZoneCity(zone) }) }}</p>
        <p v-if="!sale.events.length">
          {{ t('admin.sales.historyNone') }}
        </p>
        <ol v-else>
          <li
            v-for="event in sale.events"
            :key="event.id"
          >
            <strong>{{ t(`admin.sales.events.${event.action}`) }}</strong>
            <span>{{ formatMoment(Date.parse(event.at), zone) }}<template v-if="event.amountCents !== null">, {{ price(event.amountCents) }}</template></span>
            <span>{{ event.by ? t('admin.journal.by', { name: event.by }) : t(`admin.sales.actors.${event.actor}`) }}</span>
          </li>
        </ol>
      </AccountPanel>
    </div>
  </AdminPage>
</template>

<style scoped>
.column { display: grid; gap: 2.5rem; }
.facade li { max-width: none; }
.notice { margin: 0 0 1.5rem; }
.why { margin-top: .75rem; font-weight: 600; }
dl { margin: 1rem 0 0; }
dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 1rem; padding: .5rem 0; }
dd { margin: 0; font-weight: 600; }
dl > div + div { border-top: 1px solid var(--trait); }
form { display: grid; gap: 1rem; }
ul, ol { margin: .5rem 0 0; padding: 0; list-style: none; }
li { display: grid; grid-template-columns: 1fr auto; gap: 0 1rem; padding: .75rem 0; }
li + li { border-top: 1px solid var(--trait); }
li span:last-child, ol strong { grid-column: 1 / -1; }
ol span::first-letter, .when::first-letter { text-transform: uppercase; }
</style>
