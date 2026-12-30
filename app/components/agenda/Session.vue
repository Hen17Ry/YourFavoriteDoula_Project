<script setup lang="ts">
import { formatMinute, formatMoment, getLocalDay, getLocalMinute, getZoneCity } from '#shared/utils/zones'

/** Changer la date d'une séance de groupe, ou l'annuler. La doula du groupe et l'administrateur ont le même formulaire. */
interface Session { id: string, startsAt: string, status: 'SCHEDULED' | 'CANCELLED' }
const { session, zone, side } = defineProps<{ session: Session, zone: string, side: 'doula' | 'admin' }>()
const emit = defineEmits<{ done: [message: string] }>()
const { t, te } = useI18n()
const id = useId()
const mode = ref<'move' | 'cancel' | null>(null)
const day = ref(''), minute = ref(0), error = ref('')
const { pending, problem, minutes, send } = useAuthRequest()
const field = useTemplateRef('field')
/** Une date d'il y a des années est refusée comme mal écrite : la réponse utile reste la même. */
const refusal = computed(() => problem.value === 'invalid' ? 'past' : problem.value)
const when = computed(() => formatMoment(Date.parse(session.startsAt), zone))
async function open(next: 'move' | 'cancel') {
  mode.value = next
  problem.value = null
  error.value = ''
  day.value = getLocalDay(Date.parse(session.startsAt), zone)
  minute.value = getLocalMinute(Date.parse(session.startsAt), zone)
  await nextTick()
  field.value?.focus()
}
async function submit() {
  if (mode.value === 'move' && !/^20\d\d-\d\d-\d\d$/.test(day.value)) {
    error.value = t('doula.session.dayError')
    return field.value?.focus()
  }
  const isMove = mode.value === 'move'
  if (!await send(`/api/${side}/sessions/${isMove ? 'move' : 'cancel'}`, isMove ? { id: session.id, day: day.value, minute: minute.value } : { id: session.id })) return
  mode.value = null
  emit('done', t(isMove ? 'doula.session.moved' : 'doula.session.cancelled'))
}
</script>

<template>
  <div class="session">
    <div
      v-if="!mode"
      class="choices"
    >
      <button
        class="lien"
        type="button"
        :aria-label="`${t(session.status === 'CANCELLED' ? 'doula.session.new' : 'doula.session.move')} : ${when}`"
        @click="open('move')"
      >
        {{ t(session.status === 'CANCELLED' ? 'doula.session.new' : 'doula.session.move') }}
      </button>
      <button
        v-if="session.status === 'SCHEDULED'"
        class="lien"
        type="button"
        :aria-label="`${t('doula.session.cancel')} : ${when}`"
        @click="open('cancel')"
      >
        {{ t('doula.session.cancel') }}
      </button>
    </div>
    <form
      v-else
      novalidate
      @submit.prevent="submit"
    >
      <template v-if="mode === 'move'">
        <p>{{ t('doula.session.moveText', { city: getZoneCity(zone) }) }}</p>
        <div class="pair">
          <div class="field">
            <label :for="`${id}-day`">{{ t('doula.session.day') }}</label>
            <input
              :id="`${id}-day`"
              ref="field"
              v-model="day"
              type="date"
              required
              :aria-invalid="error ? 'true' : undefined"
              :aria-describedby="`${id}-error`"
              @input="error = ''"
            >
          </div>
          <div class="field">
            <label :for="`${id}-hour`">{{ t('doula.session.hour') }}</label>
            <select
              :id="`${id}-hour`"
              v-model="minute"
            >
              <option
                v-for="n in listMinutes(0, 1425, minute)"
                :key="n"
                :value="n"
              >
                {{ formatMinute(n) }}
              </option>
            </select>
          </div>
        </div>
        <p
          :id="`${id}-error`"
          class="problem"
          role="alert"
        >
          {{ error }}
        </p>
      </template>
      <p v-else>
        {{ t('doula.session.cancelText') }}
      </p>
      <p
        v-if="refusal && te(`doula.session.${refusal}`)"
        class="notice"
        role="alert"
      >
        {{ t(`doula.session.${refusal}`) }}
      </p>
      <AccountNotice
        v-else
        :problem="problem"
        :minutes="minutes"
      />
      <AccountActions
        :label="t(mode === 'move' ? 'doula.session.moveSubmit' : 'doula.session.cancelSubmit')"
        :pending="pending"
        :back="mode === 'cancel' ? t('doula.session.keep') : undefined"
        @cancel="mode = null"
      />
    </form>
  </div>
</template>

<style scoped>
.choices { display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
form { display: grid; gap: 1rem; margin: .5rem 0 1rem; padding: 1.25rem; background: var(--voile); border-radius: 18px; }
.pair { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: .75rem; max-width: 26rem; }
.notice { margin: 0; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
