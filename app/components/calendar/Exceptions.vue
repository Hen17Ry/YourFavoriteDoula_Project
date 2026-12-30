<script setup lang="ts">
import { exceptionSchema, HOURS_PURPOSES } from '#shared/utils/calls'
import type { HoursPurpose } from '#shared/utils/calls'
import { addDays, formatDay, formatMinute, getLocalDay } from '#shared/utils/zones'

const { t } = useI18n()
const { calendar, refresh } = useCalendar()
const open = inject(openRowKey)!
const status = useStatusOf(open)
const { pending, problem, minutes, send } = useAuthRequest()

const today = () => getLocalDay(Date.now(), calendar.value.timezone)
const start = () => ({ kind: 'BLOCKED' as 'BLOCKED' | 'OPEN', firstDay: today(), lastDay: today(), allDay: true, from: 540, to: 720, purpose: 'BOTH' as HoursPurpose })
const draft = reactive(start())
const error = ref('')
watch(open, (name) => {
  error.value = ''
  problem.value = null
  if (name === 'exception') Object.assign(draft, start())
})
// Le dernier jour suit le premier tant qu'il est plus tôt
watch(() => draft.firstDay, (day) => {
  if (day > draft.lastDay) draft.lastDay = day
})
const name = (day: string) => formatDay(Date.parse(`${day}T12:00:00Z`), 'UTC')
type Item = typeof calendar.value.exceptions[number]
const days = ({ firstDay, lastDay }: Item) => firstDay === lastDay ? name(firstDay) : t('doula.hours.days2', { from: name(firstDay), to: name(lastDay) })
const what = ({ kind, startMinute, endMinute, purpose }: Item) => `${t(kind === 'OPEN' ? 'doula.hours.isOpen' : 'doula.hours.isBlocked')}, ${startMinute === 0 && endMinute === 1440 ? t('doula.hours.allDayValue') : t('doula.hours.range', { from: formatMinute(startMinute), to: endMinute === 1440 ? t('doula.hours.midnight') : formatMinute(endMinute) }).toLowerCase()}${purpose === 'BOTH' ? '' : ` (${t(`doula.hours.only.${purpose}`)})`}`

async function finish() {
  await refresh()
  open.value = null
  await nextTick()
  status.value = t('doula.hours.saved')
}
async function save() {
  const { kind, firstDay, lastDay, allDay, from, to, purpose } = draft
  const isAllDay = kind === 'BLOCKED' && allDay
  const body = { kind, firstDay, lastDay, startMinute: isAllDay ? 0 : from, endMinute: isAllDay ? 1440 : to, purpose: kind === 'OPEN' ? purpose : 'BOTH' }
  const result = exceptionSchema.safeParse(body)
  error.value = result.success ? '' : t(!isAllDay && to - from < (body.purpose === 'APPOINTMENTS' ? 90 : 20) ? 'doula.hours.rangeError' : 'doula.hours.dateError')
  if (!error.value && await send('/api/doula/calendar/exceptions', body)) return finish()
  if (problem.value === 'full') error.value = t('doula.hours.full')
}
async function remove(id: string) {
  if (await send('/api/doula/calendar/exceptions/remove', { id })) await finish()
}
</script>

<template>
  <AccountPanel
    :title="t('doula.hours.exceptions')"
    :status="status"
  >
    <p class="help">
      {{ t('doula.hours.exceptionsHelp') }}
    </p>
    <ul>
      <li
        v-for="item in calendar.exceptions"
        :key="item.id"
      >
        <div>
          <p class="days">
            {{ days(item) }}
          </p>
          <p>{{ what(item) }}</p>
        </div>
        <button
          class="lien"
          type="button"
          :aria-label="t('doula.hours.removeException', { what: days(item) })"
          @click="remove(item.id)"
        >
          {{ t('doula.hours.remove') }}
        </button>
      </li>
    </ul>
    <AccountNotice
      v-if="open !== 'exception'"
      :problem="problem"
      :minutes="minutes"
    />
    <AccountRow
      name="exception"
      :value="calendar.exceptions.length ? '' : t('doula.hours.noException')"
      :action="t('doula.hours.new')"
    >
      <form
        novalidate
        @submit.prevent="save"
      >
        <div class="field">
          <label for="kind">{{ t('doula.hours.kind') }}</label>
          <select
            id="kind"
            v-model="draft.kind"
          >
            <option value="BLOCKED">
              {{ t('doula.hours.BLOCKED') }}
            </option>
            <option value="OPEN">
              {{ t('doula.hours.OPEN') }}
            </option>
          </select>
        </div>
        <div class="dates">
          <div
            v-for="key in (['firstDay', 'lastDay'] as const)"
            :key="key"
            class="field"
          >
            <label :for="key">{{ t(`doula.hours.${key}`) }}</label>
            <input
              :id="key"
              v-model="draft[key]"
              type="date"
              :min="key === 'lastDay' ? draft.firstDay : today()"
              :max="addDays(today(), 730)"
              required
            >
          </div>
        </div>
        <label
          v-if="draft.kind === 'BLOCKED'"
          class="check"
        ><input
          v-model="draft.allDay"
          type="checkbox"
        >{{ t('doula.hours.allDay') }}</label>
        <CalendarTimeRange
          v-if="draft.kind === 'OPEN' || !draft.allDay"
          v-model:from="draft.from"
          v-model:to="draft.to"
        />
        <div
          v-if="draft.kind === 'OPEN'"
          class="field"
        >
          <label for="purpose">{{ t('doula.hours.purpose') }}</label>
          <select
            id="purpose"
            v-model="draft.purpose"
          >
            <option
              v-for="purpose in HOURS_PURPOSES"
              :key="purpose"
              :value="purpose"
            >
              {{ t(`doula.hours.purposes.${purpose}`) }}
            </option>
          </select>
        </div>
        <p
          class="problem"
          role="alert"
        >
          {{ error }}
        </p>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.save')"
          :pending="pending"
          @cancel="open = null"
        />
      </form>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
.help { margin-top: .375rem; color: var(--gris); }
.facade li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; max-width: none; padding: .75rem 0; border-bottom: 1px solid var(--trait); }
.days { font-weight: 600; }
.days::first-letter { text-transform: uppercase; }
form { display: grid; gap: 1rem; }
.dates { display: flex; flex-wrap: wrap; gap: 1rem .75rem; }
.dates .field { flex: 1 1 10rem; min-width: 0; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
