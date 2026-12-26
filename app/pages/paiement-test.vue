<script setup lang="ts">
definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('testPay.title')} · ${t('home.title')}`, robots: 'noindex' })

interface Page { status: 'open' | 'paid' | 'failed' | 'expired', amountCents: number, currency: string, label: string, saveMethod: boolean, cancelUrl: string, returnUrl: string }
const NOTICES = ['now', 'late', 'twice', 'lost'] as const
const id = ref('')
const page = shallowRef<Page | null>(null)
const step = ref<'pay' | 'bank'>('pay')
const refused = ref(false)
const nextFails = ref(false)
const notice = ref<typeof NOTICES[number]>('now')
const { pending, problem, send } = useAuthRequest()
const heading = useTemplateRef<HTMLElement>('heading')

onMounted(async () => {
  id.value = window.location.hash.slice(1)
  page.value = await send<Page>('/api/test-payment/open', { id: id.value })
})
async function go(next: typeof step.value, wasRefused = false) {
  step.value = next
  refused.value = wasRefused
  await nextTick()
  heading.value?.focus()
}
async function pay() {
  const result = await send<{ returnUrl: string }>('/api/test-payment/act', { id: id.value, notice: notice.value, nextFails: nextFails.value })
  if (result) window.location.assign(result.returnUrl)
}
</script>

<!-- Page d'un faux prestataire : aucun champ de carte, rien à inventer. Elle n'existe que sur cette machine. -->
<template>
  <AuthWindow>
    <p class="test">
      {{ t('testPay.mark') }}
    </p>
    <h1
      ref="heading"
      :key="step"
      tabindex="-1"
    >
      {{ t(step === 'bank' ? 'testPay.bank' : 'testPay.title') }}
    </h1>
    <p
      v-if="!page"
      role="status"
    >
      {{ t(problem ? 'testPay.unknown' : 'testPay.loading') }}
    </p>
    <template v-else-if="page.status !== 'open' || problem">
      <p role="status">
        {{ t('testPay.closed') }}
      </p>
      <a
        class="btn"
        :href="page.status === 'paid' ? page.returnUrl : page.cancelUrl"
      >{{ t('testPay.back') }}</a>
    </template>
    <template v-else-if="step === 'pay'">
      <p class="amount">
        {{ formatPrice({ amount: page.amountCents, currency: page.currency }) }}
      </p>
      <p>{{ t('testPay.label', { label: page.label }) }}</p>
      <p
        v-if="refused"
        class="notice"
        role="alert"
      >
        {{ t('testPay.refused') }}
      </p>
      <button
        class="btn"
        type="button"
        :aria-disabled="pending"
        @click="pay"
      >
        {{ t('testPay.success') }}
      </button>
      <button
        class="lien"
        type="button"
        @click="go('bank')"
      >
        {{ t('testPay.withBank') }}
      </button>
      <button
        class="lien"
        type="button"
        @click="go('pay', true)"
      >
        {{ t('testPay.refuse') }}
      </button>
      <a
        class="lien"
        :href="page.cancelUrl"
      >{{ t('testPay.leave') }}</a>
      <div class="field">
        <label for="notice">{{ t('testPay.notice') }}</label>
        <select
          id="notice"
          v-model="notice"
        >
          <option
            v-for="item in NOTICES"
            :key="item"
            :value="item"
          >
            {{ t(`testPay.notices.${item}`) }}
          </option>
        </select>
      </div>
      <label
        v-if="page.saveMethod"
        class="check"
      >
        <input
          v-model="nextFails"
          type="checkbox"
          name="nextFails"
        >
        <span>{{ t('testPay.nextFails') }}</span>
      </label>
    </template>
    <template v-else>
      <p>{{ t('testPay.bankText') }}</p>
      <button
        class="btn"
        type="button"
        :aria-disabled="pending"
        @click="pay"
      >
        {{ t('testPay.bankYes') }}
      </button>
      <button
        class="lien"
        type="button"
        @click="go('pay', true)"
      >
        {{ t('testPay.bankNo') }}
      </button>
    </template>
  </AuthWindow>
</template>

<style scoped>
.test { width: fit-content; padding: .25rem .75rem; margin-bottom: 1rem; background: var(--beurre); border: 2px solid var(--action); font-weight: 700; }
.amount { margin-top: .75rem; font-size: 2.75rem; font-weight: 700; line-height: 1.1; }
.notice { margin-top: 1rem; }
.btn { width: 100%; margin-top: 1.5rem; }
.lien { display: flex; width: fit-content; margin-top: .25rem; }
.field { margin-top: 1.5rem; }
.check { margin-top: 1rem; }
</style>
