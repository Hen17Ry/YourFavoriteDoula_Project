<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'public' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('call.title')} · ${t('home.title')}`, robots: 'noindex' })

interface Call { startsAt: string, endsAt: string, timezone: string, channel: 'VIDEO' | 'PHONE', cancelled: boolean, canChange: boolean, doula: string, move: { doulas: { id: string, firstName: string }[], slots: { at: string, doulas: number[] }[], other: boolean } }
// Lu une fois, retiré de l'adresse. Ouvrir le lien ne change rien : chaque changement demande un geste.
const { token, read } = useLinkToken()
const { pending, problem, minutes, send } = useAuthRequest()
const call = shallowRef<Call | null>(null)
const step = ref<'view' | 'move' | 'cancel' | 'moved' | 'cancelled'>('view')
const slot = ref('')
const zone = ref('Europe/Paris')
const pickError = ref('')
const picker = useTemplateRef('picker')
const slots = computed(() => call.value?.move.slots.map(({ at }) => at) ?? [])
/** La sienne. Une autre seulement si la sienne n'a plus aucune heure, et c'est écrit. */
const doula = computed(() => {
  const index = call.value?.move.slots.find(({ at }) => at === slot.value)?.doulas[0]
  return index === undefined ? null : call.value!.move.doulas[index]!
})
const moment = computed(() => call.value ? { when: formatMoment(Date.parse(call.value.startsAt), call.value.timezone), city: getZoneCity(call.value.timezone) } : { when: '', city: '' })
const heading = useTemplateRef<HTMLElement>('heading')

async function load() {
  problem.value = null
  const result = await send<Call>('/api/calls/open', { token: token.value })
  if (result) call.value = result
}
watch(read, () => {
  if (token.value) load()
})
async function go(next: typeof step.value) {
  problem.value = null
  pickError.value = ''
  slot.value = ''
  zone.value = call.value!.timezone
  step.value = next
  await nextTick()
  heading.value?.focus()
}
async function move() {
  if (!slot.value) {
    pickError.value = t('site.booking.pick')
    return picker.value?.focus()
  }
  const startsAt = slot.value, taker = doula.value!
  if (await send('/api/calls/move', { token: token.value, startsAt, doulaId: taker.id })) {
    call.value = { ...call.value!, startsAt, doula: taker.firstName }
    step.value = 'moved'
  }
  else if (problem.value === 'taken') {
    slot.value = ''
    const fresh = await send<Call>('/api/calls/open', { token: token.value })
    if (fresh) call.value = fresh
    problem.value ??= 'taken'
    await nextTick()
    picker.value?.focus()
  }
}
async function cancel() {
  if (await send('/api/calls/cancel', { token: token.value })) step.value = 'cancelled'
}
</script>

<template>
  <AuthWindow :wide="step === 'move'">
    <AuthState
      v-if="problem === 'too-many'"
      :title="t('auth.tooMany.title')"
      :text="t('auth.tooMany.text', { n: minutes }, minutes)"
      :action="t('auth.tooMany.action')"
      @action="call ? problem = null : load()"
    />
    <AuthState
      v-else-if="problem === 'expired' || problem === 'invalid' || (read && !token)"
      :title="t('call.expired')"
      :text="t('call.expiredText')"
      :action="t('call.again')"
      to="/reserver"
    />
    <AuthState
      v-else-if="step === 'cancelled' || call?.cancelled"
      :title="t('call.cancelled')"
      :text="t('call.cancelledText')"
      :action="t('call.again')"
      to="/reserver"
    />
    <AuthState
      v-else-if="step === 'moved'"
      :title="t('call.moved')"
      :text="t('call.movedText', { ...moment, doula: call!.doula })"
      :action="t('call.home')"
      to="/"
    />
    <template v-else-if="!call">
      <h1>{{ t('call.title') }}</h1>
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
        {{ t('call.loading') }}
      </p>
    </template>
    <template v-else>
      <h1
        ref="heading"
        :key="step"
        tabindex="-1"
      >
        {{ t(step === 'move' ? 'call.moveTitle' : step === 'cancel' ? 'call.cancelTitle' : 'call.title') }}
      </h1>
      <p class="moment">
        {{ t('call.when', moment) }}
      </p>
      <p
        v-if="problem"
        class="notice"
        role="alert"
      >
        {{ t(problem === 'taken' ? 'site.booking.taken' : 'account.problem.unavailable') }}
      </p>
      <template v-if="step === 'view'">
        <p>{{ t(call.channel === 'PHONE' ? 'call.phone' : 'call.video', { doula: call.doula, n: (Date.parse(call.endsAt) - Date.parse(call.startsAt)) / 60_000 }) }}</p>
        <p v-if="!call.canChange">
          {{ t('call.started') }}
        </p>
        <template v-else>
          <button
            class="btn line"
            type="button"
            @click="go('move')"
          >
            {{ t('call.move') }}
          </button>
          <button
            class="lien"
            type="button"
            @click="go('cancel')"
          >
            {{ t('call.cancel') }}
          </button>
        </template>
      </template>
      <form
        v-else-if="step === 'move'"
        @submit.prevent="move"
      >
        <template v-if="slots.length">
          <p>{{ t('call.moveText') }}</p>
          <p
            v-if="call.move.other"
            class="notice"
          >
            {{ t('call.other', { doula: call.doula }) }}
          </p>
          <BookingSlotPicker
            ref="picker"
            v-model:slot="slot"
            v-model:zone="zone"
            :slots="slots"
            @update:slot="pickError = ''"
          />
          <p
            class="error"
            role="alert"
          >
            {{ pickError }}
          </p>
          <p
            v-if="call.move.other && doula"
            class="with"
            role="status"
          >
            {{ t('site.booking.with', { doula: doula.firstName }) }}
          </p>
          <button
            class="btn"
            :aria-busy="pending"
          >
            {{ slot ? t('call.moveSubmit', { when: formatMoment(Date.parse(slot), zone) }) : t('call.moveEmpty') }}
          </button>
        </template>
        <p v-else>
          {{ t('call.noSlots') }}
        </p>
        <button
          class="lien"
          type="button"
          @click="go('view')"
        >
          {{ t('call.back') }}
        </button>
      </form>
      <template v-else>
        <p>{{ t('call.cancelText') }}</p>
        <button
          class="btn"
          type="button"
          :aria-busy="pending"
          @click="cancel"
        >
          {{ t('call.cancelSubmit') }}
        </button>
        <button
          class="lien"
          type="button"
          @click="go('view')"
        >
          {{ t('call.back') }}
        </button>
      </template>
    </template>
  </AuthWindow>
</template>

<style scoped>
.moment::first-letter { text-transform: uppercase; }
.moment { margin-top: 1rem; font-size: 1.25rem; font-weight: 600; line-height: 1.35; }
.moment + p, form { margin-top: 1rem; }
.notice { margin-top: 1.25rem; }
.btn { display: flex; margin-top: 1.5rem; }
.lien { margin-top: .75rem; }
.picker { margin-top: 1.5rem; }
.error { min-height: 1.75rem; padding-top: .375rem; font-weight: 600; color: var(--alerte); }
.error + .btn { margin-top: .25rem; }
.with { font-weight: 600; }
@media (max-width: 47.99rem) { .btn { width: 100%; } }
</style>
