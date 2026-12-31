<script setup lang="ts">
import { CAPACITY, getSessionTimes, nameSchema, SESSION_COUNT, SESSION_MINUTES } from '#shared/utils/admin'
import { meetingUrlSchema } from '#shared/utils/calls'
import { addDays, formatMinute, formatMoment, getLocalDay, getLocalMinute, getZoneCity } from '#shared/utils/zones'
import type { InternalApi } from 'nitropack/types'

type Data = InternalApi['/api/admin/cohorts']['get']
/** Créer ou modifier un groupe. La première date remplit les cinq autres, une semaine après l'autre. */
const { cohort, data } = defineProps<{ cohort?: Data['cohorts'][number], data: Data }>()
const emit = defineEmits<{ done: [message: string], cancel: [] }>()
const { t } = useI18n()
const id = useId()
const STATUSES = ['DRAFT', 'OPEN', 'CLOSED'] as const

const toRow = (start: string) => ({ day: getLocalDay(Date.parse(start), data.timezone), minute: getLocalMinute(Date.parse(start), data.timezone) })
const saved = () => cohort ? cohort.sessions.map(({ startsAt }) => toRow(startsAt)) : Array.from({ length: SESSION_COUNT }, () => ({ day: '', minute: 600 }))
const first = cohort?.sessions[0]
const length = first ? (Date.parse(first.endsAt) - Date.parse(first.startsAt)) / 60_000 : 90
const draft = reactive({
  name: cohort?.name ?? '', offerId: cohort?.offerId ?? data.offers[0]?.id ?? '', doulaId: cohort?.doula.id ?? '',
  capacity: cohort?.capacity ?? CAPACITY[1], meetingUrl: cohort?.sessions.at(-1)?.meetingUrl ?? '', status: cohort?.status ?? 'DRAFT' as typeof STATUSES[number], minutes: length,
})
const dates = ref(saved())
const isFrozen = Boolean(cohort?.isLinked)
const areDatesChanged = computed(() => draft.minutes !== length || JSON.stringify(dates.value) !== JSON.stringify(saved()))
/** La doula actuelle reste dans la liste, même si elle ne reçoit plus de nouveaux groupes. */
const doulas = computed(() => cohort && !data.doulas.some(({ id }) => id === cohort.doula.id) ? [{ id: cohort.doula.id, firstName: cohort.doula.firstName }, ...data.doulas] : data.doulas)

let isEdited = Boolean(cohort)
function change(index: number) {
  errors.dates = ''
  if (index) isEdited = true
  const start = dates.value[0]!
  if (!index && !isEdited && start.day) dates.value = dates.value.map((_, i) => ({ day: addDays(start.day, i * 7), minute: start.minute }))
}

const errors = reactive({ name: '', doula: '', url: '', dates: '' })
const { pending, problem, minutes, details, send } = useAuthRequest()
const name = useTemplateRef('name'), form = useTemplateRef('form')
async function submit() {
  problem.value = null
  const sessions = { minutes: draft.minutes, dates: dates.value }
  const isNew = !cohort || (areDatesChanged.value && !isFrozen)
  errors.name = nameSchema.safeParse(draft.name).success ? '' : t('admin.cohorts.nameError')
  errors.doula = draft.doulaId ? '' : t('admin.pickError')
  errors.url = !draft.meetingUrl || meetingUrlSchema.safeParse(draft.meetingUrl).success ? '' : t('doula.hours.linkError')
  errors.dates = !isNew || (dates.value.every(({ day }) => /^20\d\d-\d\d-\d\d$/.test(day)) && getSessionTimes(sessions, data.timezone)) ? '' : t('admin.cohorts.datesError')
  await nextTick()
  if (errors.name) return name.value?.focus()
  if (errors.doula || errors.url || errors.dates) return form.value?.querySelector<HTMLElement>('[data-wrong] :is(input, select)')?.focus()
  const { minutes: _, ...values } = draft, rest = { ...values, meetingUrl: values.meetingUrl || null }
  const done = cohort
    ? await send('/api/admin/cohorts', { ...rest, id: cohort.id, sessions: isNew ? sessions : null }, 'PUT')
    : await send('/api/admin/cohorts', { ...rest, sessions })
  if (done) emit('done', t(cohort ? 'account.saved' : 'admin.cohorts.created'))
}
</script>

<template>
  <form
    ref="form"
    novalidate
    @submit.prevent="submit"
  >
    <div class="pair">
      <div class="field">
        <label :for="`${id}-name`">{{ t('admin.cohorts.name') }}</label>
        <input
          :id="`${id}-name`"
          ref="name"
          v-model="draft.name"
          type="text"
          maxlength="80"
          autocomplete="off"
          required
          :aria-invalid="errors.name ? 'true' : undefined"
          :aria-describedby="`${id}-name-error`"
          @input="errors.name = ''"
        >
        <p
          :id="`${id}-name-error`"
          class="problem"
          role="alert"
        >
          {{ errors.name }}
        </p>
      </div>
      <div
        class="field"
        :data-wrong="errors.doula || undefined"
      >
        <AdminDoulaSelect
          v-model="draft.doulaId"
          :label="t('admin.doula')"
          :options="doulas"
          :wrong="Boolean(errors.doula)"
          @update:model-value="errors.doula = ''"
        />
        <p
          class="problem"
          role="alert"
        >
          {{ errors.doula }}
        </p>
      </div>
      <div
        v-if="!cohort && data.offers.length > 1"
        class="field"
      >
        <label :for="`${id}-offer`">{{ t('admin.cohorts.offer') }}</label>
        <select
          :id="`${id}-offer`"
          v-model="draft.offerId"
        >
          <option
            v-for="offer in data.offers"
            :key="offer.id"
            :value="offer.id"
          >
            {{ offer.name }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${id}-capacity`">{{ t('admin.cohorts.capacity') }}</label>
        <select
          :id="`${id}-capacity`"
          v-model="draft.capacity"
        >
          <option
            v-for="n in CAPACITY[1] - CAPACITY[0] + 1"
            :key="n"
            :value="CAPACITY[0] + n - 1"
          >
            {{ CAPACITY[0] + n - 1 }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${id}-status`">{{ t('admin.cohorts.status') }}</label>
        <select
          :id="`${id}-status`"
          v-model="draft.status"
        >
          <option
            v-for="status in STATUSES"
            :key="status"
            :value="status"
          >
            {{ t(`admin.cohorts.statuses.${status}`) }}
          </option>
        </select>
      </div>
    </div>
    <div
      class="field"
      :data-wrong="errors.url || undefined"
    >
      <label :for="`${id}-url`">{{ t('admin.cohorts.url') }}</label>
      <input
        :id="`${id}-url`"
        v-model="draft.meetingUrl"
        type="url"
        inputmode="url"
        autocomplete="off"
        placeholder="https://"
        :aria-describedby="`${id}-url-help ${id}-url-error`"
        :aria-invalid="errors.url ? 'true' : undefined"
        @input="errors.url = ''"
      >
      <p
        :id="`${id}-url-help`"
        class="hint"
      >
        {{ t('admin.cohorts.urlHelp') }}
      </p>
      <p
        :id="`${id}-url-error`"
        class="problem"
        role="alert"
      >
        {{ errors.url }}
      </p>
    </div>
    <fieldset :data-wrong="errors.dates || undefined">
      <legend>{{ t('admin.cohorts.sessions') }}</legend>
      <p>{{ isFrozen ? t('admin.cohorts.frozen') : t('admin.cohorts.zone', { city: getZoneCity(data.timezone) }) }}</p>
      <ol v-if="isFrozen">
        <li
          v-for="session in cohort!.sessions"
          :key="session.id"
        >
          {{ formatMoment(Date.parse(session.startsAt), data.timezone) }}
        </li>
      </ol>
      <template v-else>
        <div class="field length">
          <label :for="`${id}-minutes`">{{ t('admin.cohorts.minutes') }}</label>
          <select
            :id="`${id}-minutes`"
            v-model="draft.minutes"
          >
            <option
              v-for="n in SESSION_MINUTES"
              :key="n"
              :value="n"
            >
              {{ t('doula.hours.breakValue', { n }, n) }}
            </option>
          </select>
        </div>
        <div
          v-for="(date, index) in dates"
          :key="index"
          class="date"
          role="group"
          :aria-label="t('admin.cohorts.session', { n: index + 1 })"
        >
          <strong aria-hidden="true">{{ index + 1 }}</strong>
          <div class="field">
            <label :for="`${id}-day-${index}`">{{ t('admin.cohorts.day') }}</label>
            <input
              :id="`${id}-day-${index}`"
              v-model="date.day"
              type="date"
              required
              :aria-invalid="errors.dates && !date.day ? 'true' : undefined"
              @change="change(index)"
            >
          </div>
          <div class="field">
            <label :for="`${id}-hour-${index}`">{{ t('admin.cohorts.hour') }}</label>
            <select
              :id="`${id}-hour-${index}`"
              v-model="date.minute"
              @change="change(index)"
            >
              <option
                v-for="minute in listMinutes(0, 1425, date.minute)"
                :key="minute"
                :value="minute"
              >
                {{ formatMinute(minute) }}
              </option>
            </select>
          </div>
        </div>
      </template>
      <p
        class="problem"
        role="alert"
      >
        {{ errors.dates }}
      </p>
    </fieldset>
    <AdminNotice
      :problem="problem"
      :minutes="minutes"
      :details="details"
    />
    <AccountActions
      :label="t(cohort ? 'account.save' : 'admin.cohorts.create')"
      :pending="pending"
      @cancel="emit('cancel')"
    />
  </form>
</template>

<style scoped>
form { display: grid; gap: 1.25rem; }
.pair { display: grid; gap: 1.25rem; }
fieldset { display: grid; gap: .75rem; min-width: 0; margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-size: 1.1875rem; font-weight: 600; }
ol { margin: 0; padding-left: 1.5rem; }
.length { max-width: 14rem; }
.date { display: grid; grid-template-columns: 1.25rem minmax(0, 1.4fr) minmax(0, 1fr); align-items: end; gap: .5rem .75rem; max-width: 34rem; padding-top: .5rem; border-top: 1px solid var(--trait); }
.date strong { padding-bottom: .75rem; font-size: 1.1875rem; }
.date .field :is(input, select) { padding-inline: .5rem; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
/* Très petit écran : le jour et l'heure l'un sous l'autre, sinon la date est coupée. */
@media (max-width: 22.99rem) { .date { grid-template-columns: 1.25rem minmax(0, 1fr); } .date .field + .field { grid-column: 2; } .date strong { align-self: start; padding-top: 2.25rem; } }
@media (min-width: 48rem) { .pair { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
