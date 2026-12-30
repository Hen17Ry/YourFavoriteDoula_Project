<script setup lang="ts">
import { HOURS_PURPOSES, weeklyHoursSchema } from '#shared/utils/calls'
import type { HoursPurpose } from '#shared/utils/calls'
import { formatMinute } from '#shared/utils/zones'

const { t } = useI18n()
const { calendar, refresh } = useCalendar()
const open = inject(openRowKey)!
const status = useStatusOf(open)
const { pending, problem, minutes, send } = useAuthRequest()

const draft = ref<{ from: number, to: number, purpose: HoursPurpose }[]>([])
const error = ref('')
const of = (weekday: number) => calendar.value.hours.filter(range => range.weekday === weekday)
const end = (minute: number) => minute === 1440 ? t('doula.hours.midnight') : formatMinute(minute)
const summary = (weekday: number) => of(weekday).map(range => t('doula.hours.range', { from: formatMinute(range.startMinute), to: end(range.endMinute) }) + (range.purpose === 'BOTH' ? '' : ` (${t(`doula.hours.only.${range.purpose}`)})`)).join(', ') || t('doula.hours.closed')
watch(open, (name) => {
  error.value = ''
  problem.value = null
  if (name?.startsWith('day-')) draft.value = of(Number(name.slice(4))).map(({ startMinute, endMinute, purpose }) => ({ from: startMinute, to: endMinute, purpose }))
})
function add() {
  error.value = ''
  const last = draft.value.at(-1)
  // La plage suivante commence une heure après la précédente
  const from = last ? Math.min(last.to + 60, 1380) : 540
  draft.value.push({ from, to: Math.min(from + 180, 1440), purpose: 'BOTH' })
}
async function save(weekday: number) {
  const ranges = draft.value.map(({ from, to, purpose }) => ({ weekday, startMinute: from, endMinute: to, purpose })).sort((a, b) => a.startMinute - b.startMinute)
  error.value = weeklyHoursSchema.safeParse(ranges).success ? '' : t('doula.hours.rangeError')
  if (error.value) return
  if (!await send('/api/doula/calendar/hours', { hours: [...calendar.value.hours.filter(range => range.weekday !== weekday), ...ranges] }, 'PUT')) return
  await refresh()
  open.value = null
  await nextTick()
  status.value = t('doula.hours.saved')
}
</script>

<template>
  <AccountPanel
    :title="t('doula.hours.week')"
    :status="status"
  >
    <AccountRow
      v-for="weekday in 7"
      :key="weekday"
      :name="`day-${weekday}`"
      :label="t(`doula.hours.days.${weekday}`)"
      :value="summary(weekday)"
      :action="t('doula.hours.edit')"
    >
      <form
        novalidate
        @submit.prevent="save(weekday)"
      >
        <p v-if="!draft.length">
          {{ t('doula.hours.closedHelp') }}
        </p>
        <CalendarTimeRange
          v-for="(range, index) in draft"
          :key="index"
          v-model:from="range.from"
          v-model:to="range.to"
        >
          <div class="field purpose">
            <label :for="`purpose-${weekday}-${index}`">{{ t('doula.hours.purpose') }}</label>
            <select
              :id="`purpose-${weekday}-${index}`"
              v-model="range.purpose"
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
          <button
            class="lien"
            type="button"
            :aria-label="t('doula.hours.removeRange', { from: formatMinute(range.from) })"
            @click="draft.splice(index, 1); error = ''"
          >
            {{ t('doula.hours.remove') }}
          </button>
        </CalendarTimeRange>
        <button
          v-if="draft.length < 6"
          class="lien add"
          type="button"
          @click="add"
        >
          {{ t('doula.hours.add') }}
        </button>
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
form { display: grid; gap: 1rem; }
.purpose { flex: 2 1 14rem; }
.add { justify-self: start; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
