<script setup lang="ts">
import { formatDate, formatMoment, getZoneCity } from '#shared/utils/zones'
import type { SerializeObject } from 'nitropack'
import type { ProposalView } from '~~/server/utils/proposals'

/** Les versions que cette page fait lire : le serveur refuse si elles ont changé depuis. */
type Opened = SerializeObject<ProposalView> & { versions: { terms: string, charter: string } | null, isTest: boolean }

definePageMeta({ access: 'public' })
const { t, te } = useI18n()
useSeoMeta({ title: () => `${t('sale.title')} · ${t('home.title')}`, robots: 'noindex' })

/** Le jeton reste dans cet onglet, le temps d'aller payer et de revenir. */
const { token, read } = useLinkToken('proposition')
const back = useRoute().query.retour
const { pending, problem, minutes, send } = useAuthRequest()
const offer = shallowRef<Opened | null>(null)
const accepted = reactive({ terms: false, charter: false, card: false })
/** En trois fois, la carte est gardée : cela se demande à part, avec les montants et les dates. */
const boxes = computed(() => (['terms', 'charter', 'card'] as const).filter(key => key !== 'card' || offer.value!.installmentCount > 1))
const isMissing = computed(() => boxes.value.some(key => !accepted[key]))
const cardWords = computed(() => {
  const [, second, third] = offer.value!.schedule
  return second && third ? { second: price(second.amountCents), day2: day(second.dueAt), third: price(third.amountCents), day3: day(third.dueAt), total: price(offer.value!.priceCents) } : {}
})
const missing = ref(false)
const refusal = ref('')
const renewed = ref(false)
const waited = ref(0)
const { contact } = useSite()
const landing = useLanding()

const zone = computed(() => offer.value?.timezone ?? 'Europe/Paris')
const price = (amount: number) => formatPrice({ amount, currency: offer.value!.currency })
const day = (date: string) => formatDate(Date.parse(date), zone.value)
/** Revenue de la page de paiement, mais la confirmation n'est pas encore arrivée au serveur. */
const isWaiting = computed(() => back === 'ok' && offer.value?.state === 'open' && offer.value.paying)
const view = computed(() => {
  if (problem.value === 'too-many') return 'too-many'
  if ((read.value && !token.value) || problem.value === 'expired' || problem.value === 'invalid') return 'lost'
  if (renewed.value) return 'renewed'
  if (!offer.value) return 'loading'
  return isWaiting.value ? 'waiting' : offer.value.state
})

async function load() {
  problem.value = null
  const result = await send<Opened>('/api/sales/open', { token: token.value })
  if (result) offer.value = result
}
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))
async function follow() {
  await load()
  // Un essai toutes les trois secondes, pendant deux minutes. Ensuite, l'e-mail prend le relais.
  if (isWaiting.value && waited.value++ < 40) timer = setTimeout(follow, 3000)
}
watch(read, () => {
  if (token.value) follow()
})
const heading = useTemplateRef<HTMLElement>('heading')
watch(view, async (now, before) => {
  if (before === 'loading') return
  await nextTick()
  heading.value?.focus()
})

const form = useTemplateRef('form')
async function pay() {
  refusal.value = ''
  missing.value = isMissing.value
  if (missing.value) return form.value?.querySelector<HTMLElement>('input:not(:checked)')?.focus()
  const result = await send<{ url: string }>('/api/sales/start', { token: token.value, ...offer.value?.versions, card: accepted.card })
  if (result) return void window.location.assign(result.url)
  await explain()
}
async function renew() {
  refusal.value = ''
  if (await send('/api/sales/renew', { token: token.value })) renewed.value = true
  else await explain()
}
/** Le refus d'une vente a son propre texte. La page est relue : elle montre l'état d'aujourd'hui. */
async function explain() {
  const code = problem.value
  if (!code || !te(`sale.refused.${code}`)) return
  // Un texte vient de changer : il se relit et s'accepte à nouveau
  if (String(code) === 'terms-changed') Object.assign(accepted, { terms: false, charter: false, card: false })
  await load()
  refusal.value = t(`sale.refused.${code}`)
}
</script>

<template>
  <AuthWindow :wide="view === 'open'">
    <template v-if="view === 'open' && offer">
      <SaleTestBand v-if="offer.isTest" />
      <h1
        ref="heading"
        tabindex="-1"
      >
        {{ t('sale.title') }}
      </h1>
      <p
        v-if="back === 'non'"
        class="notice"
        role="status"
      >
        {{ t('sale.notPaid') }}
      </p>
      <div class="two">
        <div>
          <h2>{{ offer.offer }}</h2>
          <p v-if="offer.description">
            {{ offer.description }}
          </p>
          <p class="with">
            {{ t('sale.with', { doula: offer.doula }) }}
          </p>
          <p v-if="offer.isOther">
            {{ t('sale.other', { doula: offer.doula, call: offer.callDoula }) }}
          </p>
          <h3>{{ t('sale.included') }}</h3>
          <ul class="plain">
            <li v-if="offer.sessions.length">
              {{ t('sale.sessions', { n: offer.sessions.length }) }}
            </li>
            <li v-if="offer.includedAppointments">
              {{ t('sale.appointments', { n: offer.includedAppointments }, offer.includedAppointments) }}
            </li>
            <li>{{ t('sale.program') }}</li>
            <li>{{ t('sale.access', { n: offer.accessMonths, day: day(offer.accessEnds) }) }}</li>
          </ul>
          <template v-if="offer.sessions.length">
            <h3>{{ t('sale.dates') }}</h3>
            <p>{{ t('sale.zone', { city: getZoneCity(zone) }) }}</p>
            <ol class="plain days">
              <li
                v-for="session in offer.sessions"
                :key="session.startsAt"
              >
                {{ formatMoment(Date.parse(session.startsAt), zone) }}
              </li>
            </ol>
          </template>
        </div>
        <div class="pay">
          <h3>{{ t('sale.price') }}</h3>
          <p class="price">
            {{ price(offer.priceCents) }}
          </p>
          <p>{{ t('sale.noExtra') }} {{ landing?.saleTax }}</p>
          <template v-if="offer.installmentCount > 1">
            <h3>{{ t('sale.schedule') }}</h3>
            <dl>
              <div
                v-for="(item, index) in offer.schedule"
                :key="item.dueAt"
              >
                <dt>{{ index ? day(item.dueAt) : t('sale.today') }}</dt>
                <dd>{{ price(item.amountCents) }}</dd>
              </div>
            </dl>
            <p>{{ t('sale.scheduleText') }}</p>
          </template>
          <h3>{{ t('sale.cancel') }}</h3>
          <p>{{ landing?.refund ?? t('sale.cancelText') }}</p>
          <form
            ref="form"
            novalidate
            @submit.prevent="pay"
          >
            <p class="read">
              <a
                v-for="key in (['terms', 'charter'] as const)"
                :key="key"
                class="lien"
                :href="key === 'terms' ? '/conditions-de-vente' : '/charte'"
                target="_blank"
              >{{ t(`sale.${key}Link`) }}</a>
            </p>
            <label
              v-for="key in boxes"
              :key="key"
              class="check"
            >
              <input
                v-model="accepted[key]"
                type="checkbox"
                :name="key"
                :aria-invalid="missing && !accepted[key] ? 'true' : undefined"
                aria-describedby="missing"
              >
              <span>{{ t(`sale.${key}`, key === 'card' ? cardWords : {}) }}</span>
            </label>
            <p
              id="missing"
              class="error"
              role="alert"
            >
              {{ missing && isMissing ? t('sale.missing') : '' }}
            </p>
            <p
              v-if="refusal || problem"
              class="notice"
              role="alert"
            >
              {{ refusal || t('account.problem.unavailable') }}
            </p>
            <p v-if="offer.installmentCount > 1">
              {{ t('sale.cardText') }}
            </p>
            <button
              class="btn"
              :aria-disabled="pending"
            >
              {{ pending ? t('sale.opening') : t('sale.pay', { price: price(offer.schedule[0]!.amountCents) }) }}
            </button>
          </form>
          <p class="after">
            {{ t('sale.safe') }}
          </p>
          <p>{{ t('sale.until', { when: formatMoment(Date.parse(offer.expiresAt), zone), city: getZoneCity(zone) }) }}</p>
        </div>
      </div>
    </template>
    <template v-else>
      <h1
        ref="heading"
        tabindex="-1"
      >
        {{ view === 'loading' ? t('sale.title') : t(`sale.states.${view}.title`) }}
      </h1>
      <template v-if="view === 'loading'">
        <template v-if="problem">
          <p
            class="notice"
            role="alert"
          >
            {{ t('auth.unavailable') }}
          </p>
          <button
            class="btn"
            type="button"
            @click="load"
          >
            {{ t('account.check.retry') }}
          </button>
        </template>
        <p
          v-else
          role="status"
        >
          {{ t('sale.loading') }}
        </p>
      </template>
      <template v-else>
        <p role="status">
          {{ view === 'waiting' && waited > 40 ? t('sale.states.waiting.long') : t(`sale.states.${view}.text`, { n: minutes, doula: offer?.doula ?? '' }) }}
        </p>
        <p
          v-if="refusal"
          class="notice"
          role="alert"
        >
          {{ refusal }}
        </p>
        <NuxtLink
          v-if="view === 'paid'"
          class="btn"
          to="/connexion?retour=/espace/achats"
        >{{ t('sale.states.paid.action') }}</NuxtLink>
        <button
          v-else-if="view === 'expired'"
          class="btn"
          type="button"
          :aria-disabled="pending"
          @click="renew"
        >
          {{ t('sale.states.expired.action') }}
        </button>
        <button
          v-else-if="view === 'too-many'"
          class="btn"
          type="button"
          @click="load"
        >
          {{ t('account.check.retry') }}
        </button>
        <a
          v-else-if="contact && view !== 'waiting' && view !== 'renewed'"
          class="btn"
          :href="`mailto:${contact}`"
        >{{ t('site.booking.none.email') }}</a>
      </template>
    </template>
  </AuthWindow>
</template>

<style scoped>
h1 { outline: none; }
h2 { font-size: 1.5rem; }
h3 { margin-top: 1.5rem; font-size: 1.125rem; font-weight: 600; }
.pay > h3:first-child { margin-top: 0; }
.two { display: grid; gap: 2rem; margin-top: 1.5rem; }
.two p { margin-top: .375rem; }
.two .with { margin-top: 1rem; font-weight: 600; }
.plain { margin: 0; padding: 0; list-style: none; }
.plain li { padding: .75rem 0; border-top: 1px solid var(--trait); }
h3 + .plain li:first-child { border: 0; }
.days { margin-top: .375rem; }
.days li::first-letter, dt::first-letter { text-transform: uppercase; }
.pay { padding: 1.5rem 1.25rem; margin-inline: -1.25rem; background: var(--rose-peche); border-radius: 20px; }
.price { font-size: 3.25rem; font-weight: 700; line-height: 1.1; letter-spacing: -.03em; }
dl { margin: .375rem 0 0; }
dl > div { display: flex; justify-content: space-between; gap: 1rem; padding: .5rem 0; border-top: 1px solid var(--craie); }
dl > div:first-child { border: 0; }
dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
form { margin-top: 1.5rem; }
.read { display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
.error { min-height: 1.75rem; font-weight: 600; }
.notice { margin-top: 1rem; }
.btn { width: 100%; margin-top: 1rem; }
@media (min-width: 64rem) {
  .two { grid-template-columns: 1fr 1fr; gap: 3rem; align-items: start; }
  .pay { margin: 0; padding: 2rem; }
}
</style>
