<script setup lang="ts">
import { meetingUrlSchema } from '#shared/utils/calls'

const { t } = useI18n()
const { calendar, refresh } = useCalendar()
const open = inject(openRowKey)!
const status = useStatusOf(open)
const { pending, problem, minutes, send } = useAuthRequest()

// Des choix courts et sûrs : les limites exactes restent celles du serveur
const CHOICES = { minNoticeHours: [2, 4, 12, 24, 48, 72, 168], openDays: [7, 14, 30, 60, 90], breakMinutes: [0, 5, 10, 15, 20, 30, 60], maxPerDay: [1, 2, 3, 4, 5, 6, 8, 10] }
const NAMES = { minNoticeHours: 'minNotice', openDays: 'openDays', breakMinutes: 'break', maxPerDay: 'max' } as const
type Rule = keyof typeof CHOICES
const rules = Object.keys(CHOICES) as Rule[]
const value = (rule: Rule, n: number) => t(`doula.hours.${NAMES[rule]}Value`, { n }, n)
const options = (rule: Rule) => [...new Set([...CHOICES[rule], calendar.value.settings[rule]])].sort((a, b) => a - b)

const draft = reactive({ ...calendar.value.settings, meetingUrl: calendar.value.settings.meetingUrl ?? '' })
const error = ref('')
const link = useTemplateRef('link')
watch(open, () => {
  error.value = ''
  problem.value = null
  Object.assign(draft, calendar.value.settings, { meetingUrl: calendar.value.settings.meetingUrl ?? '' })
})
function saveLink() {
  error.value = meetingUrlSchema.safeParse(draft.meetingUrl).success ? '' : t('doula.hours.linkError')
  return error.value ? link.value?.focus() : save()
}
async function save() {
  if (!await send('/api/doula/calendar/settings', { ...draft, meetingUrl: draft.meetingUrl || null }, 'PUT')) return
  await refresh()
  open.value = null
  await nextTick()
  status.value = t('doula.hours.saved')
}
</script>

<template>
  <AccountPanel
    :title="t('doula.hours.settings')"
    :status="status"
  >
    <AccountRow
      name="link"
      :label="t('doula.hours.link')"
      :action="t('doula.hours.edit')"
    >
      <template #value>
        <p class="url">
          {{ calendar.settings.meetingUrl ?? t('doula.hours.noLink') }}
        </p>
      </template>
      <form
        novalidate
        @submit.prevent="saveLink"
      >
        <div class="field">
          <label for="meetingUrl">{{ t('doula.hours.newLink') }}</label>
          <input
            id="meetingUrl"
            ref="link"
            v-model="draft.meetingUrl"
            type="url"
            inputmode="url"
            autocomplete="off"
            placeholder="https://"
            required
            :aria-invalid="error ? 'true' : undefined"
            aria-describedby="meetingUrl-help meetingUrl-error"
            @input="error = ''"
          >
          <p id="meetingUrl-help">
            {{ t('doula.hours.linkHelp') }}
          </p>
          <p
            id="meetingUrl-error"
            class="problem"
            role="alert"
          >
            {{ error }}
          </p>
        </div>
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
    <AccountRow
      name="rules"
      :label="t('doula.hours.rules')"
      :action="t('doula.hours.edit')"
    >
      <template #value>
        <ul v-if="open !== 'rules'">
          <li
            v-for="rule in rules"
            :key="rule"
          >
            {{ t('doula.hours.ruleLine', { name: t(`doula.hours.${NAMES[rule]}`), value: value(rule, calendar.settings[rule]) }) }}
          </li>
        </ul>
      </template>
      <form
        novalidate
        @submit.prevent="save"
      >
        <div
          v-for="rule in rules"
          :key="rule"
          class="field"
        >
          <label :for="rule">{{ t(`doula.hours.${NAMES[rule]}`) }}</label>
          <select
            :id="rule"
            v-model="draft[rule]"
          >
            <option
              v-for="n in options(rule)"
              :key="n"
              :value="n"
            >
              {{ value(rule, n) }}
            </option>
          </select>
        </div>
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
.url { overflow-wrap: anywhere; font-size: 1rem; }
li { margin-top: .25rem; }
form { display: grid; gap: 1.25rem; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
