<script setup lang="ts">
import { formatDate, formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t, te } = useI18n()
useSeoMeta({ title: () => `${t('purchases.title')} · ${t('home.title')}`, robots: 'noindex' })
const paused = usePaused()
const { data, error, refresh } = await useFetch('/api/mother/purchases')
const kept = useKept(data, error)
const zone = computed(() => kept.value.timezone)
const day = (date: string) => formatDate(Date.parse(date), zone.value)
type Purchase = typeof kept.value.purchases[number]
const late = (purchase: Purchase) => purchase.payments.find(({ status }) => status === 'FAILED')
const isWaiting = (purchase: Purchase) => purchase.payments.some(({ status }) => status === 'PENDING')

const { retour: back, carte: card } = useRoute().query
const { pending, problem, minutes, send } = useAuthRequest()
const refusal = computed(() => problem.value && te(`purchases.refused.${problem.value}`) ? t(`purchases.refused.${problem.value}`) : '')
async function pay(paymentId: string) {
  const result = await send<{ url: string }>('/api/mother/purchases/pay', { paymentId })
  if (result) window.location.assign(result.url)
  else if (refusal.value) await refresh()
}
async function changeCard(orderId: string) {
  const result = await send<{ url: string }>('/api/mother/purchases/card', { orderId })
  if (result) window.location.assign(result.url)
  else if (refusal.value) await refresh()
}
const lateText = (purchase: Purchase) => {
  const { failure } = late(purchase)!
  return failure === 'AUTHENTICATION' ? 'purchases.confirm' : failure === 'EXPIRED_CARD' ? 'purchases.expired' : 'purchases.late'
}
// De retour de la page de paiement, la confirmation peut prendre quelques secondes
let timer: ReturnType<typeof setTimeout> | undefined, tries = 0
function follow() {
  if (kept.value.purchases.some(late) && tries++ < 40) timer = setTimeout(() => refresh().then(follow), 3000)
}
onMounted(() => back === 'ok' && follow())
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <SpaceShell home="/espace">
    <UiTop :title="t('purchases.title')" />
    <SaleTestBand
      v-if="kept.isTest && kept.purchases.length && !paused"
      class="test"
    />
    <p
      v-if="card === 'ok' && !paused"
      class="notice"
      role="status"
    >
      {{ t('purchases.cardDone') }}
    </p>
    <p
      v-if="paused && kept.purchases.length"
      class="lead"
    >
      {{ t('purchases.paused') }}
    </p>
    <UiEmpty
      v-if="!kept.purchases.length"
      icon="purchases"
      :title="t('purchases.none')"
      :text="t('purchases.noneText')"
      to="/reserver"
      :action="t('mother.state.free.action')"
    />
    <div
      v-for="purchase in kept.purchases"
      :key="purchase.number"
      class="purchase"
    >
      <AccountPanel :title="purchase.offer">
        <p
          v-if="purchase.access?.status === 'SUSPENDED' && !paused"
          class="notice"
        >
          {{ t('purchases.suspended') }}
        </p>
        <template v-if="purchase.access">
          <p class="with">
            {{ t('sale.with', { doula: purchase.access.doula }) }}
          </p>
          <p>{{ t(purchase.access.status === 'ENDED' ? 'purchases.ended' : 'purchases.until', { day: day(purchase.access.endsAt) }) }}</p>
          <p v-if="purchase.access.includedAppointments">
            {{ t('sale.appointments', { n: purchase.access.includedAppointments }, purchase.access.includedAppointments) }}
          </p>
          <template v-if="purchase.access.sessions.length && !paused">
            <h3>{{ t('purchases.sessions') }}</h3>
            <p>{{ t('sale.zone', { city: getZoneCity(zone) }) }}</p>
            <ul>
              <li
                v-for="session in purchase.access.sessions"
                :key="session.startsAt"
                class="moment"
              >
                {{ formatMoment(Date.parse(session.startsAt), zone) }}
              </li>
            </ul>
          </template>
        </template>
        <p v-else>
          {{ t('purchases.noAccess') }}
        </p>
      </AccountPanel>
      <AccountPanel :title="t('purchases.payment')">
        <template v-if="late(purchase) && !paused">
          <p
            v-if="back === 'ok'"
            role="status"
          >
            {{ t('purchases.waiting') }}
          </p>
          <template v-else>
            <p class="notice">
              {{ t(lateText(purchase)) }}
            </p>
            <button
              class="btn"
              type="button"
              :aria-disabled="pending"
              @click="pay(late(purchase)!.id)"
            >
              {{ pending ? t('sale.opening') : t(late(purchase)!.failure === 'AUTHENTICATION' ? 'purchases.confirmPay' : 'purchases.pay', { price: formatPrice({ amount: late(purchase)!.amountCents, currency: purchase.currency }) }) }}
            </button>
            <p>{{ t('purchases.newCard') }}</p>
          </template>
        </template>
        <ul>
          <li
            v-for="payment in purchase.payments"
            :key="payment.id"
            class="payment"
          >
            <span>{{ day(payment.paidAt ?? payment.dueAt) }}</span>
            <strong>{{ formatPrice({ amount: payment.amountCents, currency: purchase.currency }) }}</strong>
            <span>{{ t(`purchases.payments.${paused && (payment.status === 'PENDING' || payment.status === 'FAILED') ? 'PAUSED' : payment.status}`) }}<template v-if="payment.status === 'PAID'">, {{ t('purchases.receipt', { number: payment.receipt }) }}</template></span>
            <span v-if="payment.refundedCents">{{ t('purchases.refunded', { price: formatPrice({ amount: payment.refundedCents, currency: purchase.currency }) }) }}</span>
          </li>
        </ul>
        <p v-if="isWaiting(purchase) && !late(purchase) && !paused">
          {{ t('purchases.auto', { n: kept.noticeDays }) }}
        </p>
        <template v-if="purchase.canChangeCard && !paused">
          <button
            class="lien"
            type="button"
            :aria-disabled="pending"
            @click="changeCard(purchase.id)"
          >
            {{ pending ? t('sale.opening') : t('purchases.changeCard') }}
          </button>
          <p>{{ t('purchases.changeText') }}</p>
        </template>
        <p
          v-if="refusal"
          class="notice"
          role="alert"
        >
          {{ refusal }}
        </p>
        <AccountNotice
          v-else
          :problem="problem"
          :minutes="minutes"
        />
      </AccountPanel>
    </div>
  </SpaceShell>
</template>

<style scoped>
.purchase > * + * { margin-top: 1.75rem; }
.purchase h3 { margin-top: 1.5rem; }
.purchase + .purchase { margin-top: 2.5rem; padding-top: 2rem; border-top: 1px solid var(--trait); }
.purchase { max-width: 46rem; }
.lead { margin-bottom: 1.5rem; }
.with { margin-top: .25rem; }
.with + p, .btn + p { margin-top: .375rem; color: var(--gris); }
.notice { margin: .75rem 0; }
p.test { margin-bottom: 1.25rem; }
ul { margin: .375rem 0 1rem; padding: 0; list-style: none; }
.facade li { max-width: none; padding: .75rem 0; }
li + li { border-top: 1px solid var(--trait); }
.moment::first-letter { text-transform: uppercase; }
.payment { display: grid; grid-template-columns: 1fr auto; gap: 0 1rem; }
.payment strong { font-weight: 600; font-variant-numeric: tabular-nums; }
.payment span + span, .payment strong + span { grid-column: 1 / -1; font-size: .9375rem; color: var(--gris); }
</style>
