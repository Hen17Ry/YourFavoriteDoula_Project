<script setup lang="ts">
import { weeklyHoursSchema } from '#shared/utils/calls'
import { formatMinute } from '#shared/utils/zones'

const { t } = useI18n()
const { calendar, refresh } = useCalendar()
const open = inject(openRowKey)!
const status = useStatusOf(open)
const { pending, problem, minutes, send } = useAuthRequest()

const draft = ref<{ from: number, to: number }[]>([])
const error = ref('')
const of = (weekday: number) => calendar.value.hours.filter(range => range.weekday === weekday)
const end = (minute: number) => minute === 1440 ? t('doula.hours.midnight') : formatMinute(minute)
const summary = (weekday: number) => of(weekday).map(range => t('doula.hours.range', { from: formatMinute(range.startMinute), to: end(range.endMinute) })).join(', ') || t('doula.hours.closed')
watch(open, (name) => {
  error.value = ''
  problem.value = null
  if (name?.startsWith('day-')) draft.value = of(Number(name.slice(4))).map(({ startMinute, endMinute }) => ({ from: startMinute, to: endMinute }))
})
function add() {
  error.value = ''
  const last = draft.value.at(-1)
  // La plage suivante commence une heure après la précédente
  const from = last ? Math.min(last.to + 60, 1380) : 540
  draft.value.push({ from, to: Math.min(from + 180, 1440) })
}
async function save(weekday: number) {
  const ranges = draft.value.map(({ from, to }) => ({ weekday, startMinute: from, endMinute: to })).sort((a, b) => a.startMinute - b.startMinute)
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
.add { justify-self: start; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
</style>
