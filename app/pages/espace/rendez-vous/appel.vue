<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('call.title')} · ${t('home.title')}`, robots: 'noindex' })

/** `nouveau` : elle vient de réserver. `prevu` : elle avait déjà cet appel. `prise` : l'heure n'était plus libre. */
const state = ref(useRoute().query.etat)
const { data, error, refresh } = await useFetch('/api/mother/call')
const answer = useKept(data, error)
const call = computed(() => answer.value.call)
useAgendaClock(() => call.value?.now ?? new Date().toISOString(), () => call.value ? [call.value] : [], refresh)
const isNew = ref(state.value === 'nouveau')
/** Demandée depuis un autre navigateur : rien n'est réservé tant qu'elle n'a pas relu et confirmé. */
const waiting = computed(() => answer.value.waiting)
const step = ref<'view' | 'move' | 'cancel'>('view')
const status = ref('')
const { pending, problem, minutes, send } = useAuthRequest()
const slot = ref(''), zone = ref(call.value?.timezone ?? 'Europe/Paris'), pickError = ref('')
const picker = useTemplateRef('picker'), top = useTemplateRef('top')
const slots = computed(() => call.value?.move.slots.map(({ at }) => at) ?? [])
/** La sienne. Une autre seulement si la sienne n'a plus aucune heure, et c'est écrit. */
const taker = computed(() => {
  const index = call.value?.move.slots.find(({ at }) => at === slot.value)?.doulas[0]
  return index === undefined ? null : call.value!.move.doulas[index]!
})
const moment = computed(() => call.value ? { when: formatMoment(Date.parse(call.value.startsAt), call.value.timezone), city: getZoneCity(call.value.timezone) } : { when: '', city: '' })
const length = computed(() => call.value ? (Date.parse(call.value.endsAt) - Date.parse(call.value.startsAt)) / 60_000 : 0)
const title = computed(() => waiting.value ? t('call.waiting.title') : step.value === 'move' ? t('call.moveTitle') : step.value === 'cancel' ? t('call.cancelTitle') : isNew.value ? t('call.newTitle') : t('call.title'))

async function go(next: typeof step.value, message = '') {
  problem.value = null
  pickError.value = ''
  slot.value = ''
  zone.value = call.value?.timezone ?? zone.value
  step.value = next
  status.value = message
  await nextTick()
  top.value?.focus()
}
/** Un lien d'e-mail ouvre l'étape demandée. Il ne change rien : elle confirme ici, connectée. */
const asked = { deplacer: 'move', annuler: 'cancel' } as const
onMounted(() => {
  const action = asked[useRoute().query.action as keyof typeof asked]
  if (action && call.value?.canChange && !waiting.value) void go(action)
})
async function move() {
  if (!slot.value) {
    pickError.value = t('site.booking.pick')
    return picker.value?.focus()
  }
  const isDone = await send('/api/mother/call/move', { startsAt: slot.value, doulaId: taker.value!.id })
  const refused = problem.value
  if (!isDone && refused !== 'taken' && refused !== 'expired') return
  await refresh()
  if (isDone) {
    isNew.value = false
    return go('view', t('call.moved'))
  }
  slot.value = ''
  await nextTick()
  picker.value?.focus()
}
async function cancel() {
  if (!await send('/api/mother/call/cancel')) return
  isNew.value = false
  await refresh()
  await go('view', t('call.cancelled'))
}
async function confirm(accept: boolean) {
  const result = await send<{ state: string | null }>('/api/mother/call/confirm', { hold: waiting.value!.hold, accept })
  if (!result && problem.value !== 'expired') return
  problem.value = null
  state.value = result ? result.state : 'prise'
  isNew.value = state.value === 'nouveau'
  await refresh()
  await go('view', result && !accept ? t('call.waiting.refused') : '')
}
</script>

<template>
  <SpaceShell
    home="/espace"
    night
  >
    <UiTop
      ref="top"
      :title="title"
      :text="call ? t('call.when', moment) : null"
      :back="{ to: '/espace/rendez-vous', label: t('agenda.title') }"
    />
    <p
      class="status"
      role="status"
    >
      {{ status }}
    </p>
    <p
      v-if="step === 'view' && !status && (state === 'prise' || (state === 'prevu' && call))"
      class="notice"
    >
      {{ t(state === 'prise' ? 'call.lost' : 'call.already') }}
    </p>
    <section
      v-if="step === 'view' && !waiting && answer.word"
      class="word"
      aria-labelledby="mot"
    >
      <h2 id="mot">
        {{ t('call.word.title', { doula: answer.word.doula }) }}
      </h2>
      <p>{{ answer.word.note }}</p>
      <NuxtLink
        v-if="answer.word.lead"
        class="lien"
        :to="answer.word.lead === 'ARTICLES' ? '/articles' : '/doulas'"
      >{{ t(`call.word.${answer.word.lead}`) }}</NuxtLink>
      <p class="quiet">
        {{ t('call.word.until') }}
      </p>
    </section>
    <form
      v-if="waiting"
      class="stack"
      @submit.prevent="confirm(true)"
    >
      <p>{{ t('call.waiting.text') }}</p>
      <dl>
        <dt>{{ t('call.waiting.when') }}</dt>
        <dd>{{ t('call.when', { when: formatMoment(Date.parse(waiting.startsAt), waiting.timezone), city: getZoneCity(waiting.timezone) }) }}</dd>
        <dt>{{ t('call.waiting.with') }}</dt>
        <dd>{{ waiting.doula }}</dd>
        <dt>{{ t('call.waiting.how') }}</dt>
        <dd>{{ waiting.phone ? t('call.waiting.phone', { phone: waiting.phone }) : t('call.waiting.video') }}</dd>
      </dl>
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
      <div class="choices">
        <button
          class="btn"
          :aria-busy="pending"
        >
          {{ t('call.waiting.yes') }}
        </button>
        <button
          class="lien"
          type="button"
          @click="confirm(false)"
        >
          {{ t('call.waiting.no') }}
        </button>
      </div>
    </form>
    <UiEmpty
      v-else-if="!call"
      icon="calendar"
      :title="t('call.none')"
      :text="t('call.noneText')"
      to="/reserver"
      :action="t('call.again')"
    />
    <div
      v-else-if="step === 'view'"
      class="stack"
    >
      <p>{{ t(call.channel === 'PHONE' ? 'call.phone' : 'call.video', { doula: call.doula, n: length }) }}</p>
      <div class="choices">
        <a
          v-if="call.joinUrl"
          class="btn"
          :href="call.joinUrl"
        ><span
          class="icon icon-camera"
          aria-hidden="true"
        />{{ t('agenda.join') }}</a>
        <a
          v-else-if="call.channel === 'VIDEO'"
          class="btn line"
          :href="`/espace/appel/${call.id}`"
        >{{ t('agenda.prepare') }}</a>
        <AgendaAdd
          :item="call"
          :room="call.channel === 'VIDEO'"
          plain
        />
        <template v-if="call.canChange">
          <button
            class="lien"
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
      </div>
      <p v-if="!call.canChange">
        {{ t('call.started') }}
      </p>
      <section
        v-if="isNew"
        aria-labelledby="suite"
      >
        <h2 id="suite">
          {{ t('call.next') }}
        </h2>
        <ol>
          <li>{{ t('call.steps.mail') }}</li>
          <li>{{ t(call.channel === 'PHONE' ? 'call.steps.phone' : 'call.steps.video', { doula: call.doula }) }}</li>
          <li>{{ t('call.steps.after') }}</li>
        </ol>
      </section>
    </div>
    <form
      v-else-if="step === 'move'"
      class="stack"
      @submit.prevent="move"
    >
      <p
        v-if="problem === 'taken' || problem === 'expired'"
        class="notice"
        role="alert"
      >
        {{ t(`agenda.refused.${problem}`) }}
      </p>
      <AccountNotice
        v-else
        :problem="problem"
        :minutes="minutes"
      />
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
          v-if="call.move.other && taker"
          class="with"
          role="status"
        >
          {{ t('site.booking.with', { doula: taker.firstName }) }}
        </p>
      </template>
      <p v-else>
        {{ t('call.noSlots') }}
      </p>
      <div class="choices">
        <button
          v-if="slots.length"
          class="btn"
          :aria-busy="pending"
        >
          {{ slot ? t('call.moveSubmit', { when: formatMoment(Date.parse(slot), zone) }) : t('call.moveEmpty') }}
        </button>
        <button
          class="lien"
          type="button"
          @click="go('view')"
        >
          {{ t('call.back') }}
        </button>
      </div>
    </form>
    <form
      v-else
      class="stack"
      @submit.prevent="cancel"
    >
      <p>{{ t('call.cancelText') }}</p>
      <AccountNotice
        :problem="problem === 'expired' ? null : problem"
        :minutes="minutes"
      />
      <div class="choices">
        <button
          class="btn"
          :aria-busy="pending"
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
      </div>
    </form>
  </SpaceShell>
</template>

<style scoped>
.word { margin-bottom: 1.5rem; padding-left: 1rem; border-left: 3px solid var(--rose-vif, var(--trait)); }
.word p { margin-top: .375rem; white-space: pre-line; }
.word .quiet { color: var(--gris); font-size: .9375rem; }
.stack { display: grid; gap: 1.25rem; max-width: 44rem; }
.status { font-weight: 600; }
.status:not(:empty) { margin-bottom: 1.25rem; }
.notice { margin-bottom: 1.25rem; }
.stack .notice { margin: 0; }
.choices { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.5rem; }
.error { font-weight: 500; color: var(--alerte); }
.error:empty { display: none; }
.with { font-weight: 600; }
dl { margin: 0; border-bottom: 1px solid var(--trait); }
dt { padding-top: .75rem; font-size: .9375rem; color: var(--gris); border-top: 1px solid var(--trait); }
dd { margin: 0 0 .75rem; font-weight: 600; overflow-wrap: anywhere; }
h2 { margin-bottom: .5rem; }
ol { margin: 0; padding: 0; list-style: none; counter-reset: etape; }
li { display: grid; grid-template-columns: 2rem 1fr; padding: .75rem 0; border-top: 1px solid var(--trait); counter-increment: etape; }
li::before { content: counter(etape); font-weight: 600; }
</style>
