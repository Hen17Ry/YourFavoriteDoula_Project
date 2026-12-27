<script setup lang="ts">
import { CONSENT_VERSIONS } from '#shared/utils/consents'

const { t, locale } = useI18n()
const { account, refresh, open } = useAccount()
const { pending, problem, minutes, send } = useAuthRequest()
const journey = computed(() => account.value.mother!.journey)
const { draft, reset } = useDraft(() => ({ dueDate: journey.value.dueDate ?? '', birthDate: journey.value.birthDate ?? '' }))
const status = useStatus()
const error = ref('')
// Jamais cochée d'avance.
const accepts = ref(false)
// L'e-mail au départ. Un choix déjà fait, même « rien », reste coché.
const weekly = computed(() => account.value.mother!.weekly?.choice ?? 'EMAIL')
const wantsWeekly = ref(weekly.value !== 'NONE')
const box = useTemplateRef('box')

const readable = (day: string | null) => day
  ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))
  : t('account.journey.empty')

async function save() {
  status.value = ''
  error.value = ''
  if (!journey.value.consent && !accepts.value) {
    error.value = t('account.journey.consentError')
    return box.value?.focus()
  }
  const consent = journey.value.consent ? undefined : CONSENT_VERSIONS.HEALTH_DATA
  if (await send('/api/account/journey', { dueDate: draft.dueDate || null, birthDate: draft.birthDate || null, consent, weekly: consent && wantsWeekly.value }, 'PUT')) {
    await refresh()
    close()
    status.value = t('account.saved')
  }
  else if (problem.value === 'invalid') error.value = t('account.journey.dateError')
  else if (problem.value === 'consent') await refresh() // retiré depuis un autre appareil
}

async function withdraw() {
  if (!await send('/api/account/journey', {}, 'DELETE')) return
  await refresh()
  close()
  status.value = t('account.journey.withdrawn')
}

function close() {
  reset()
  accepts.value = false
  wantsWeekly.value = weekly.value !== 'NONE'
  error.value = ''
  open.value = null
}
</script>

<template>
  <AccountPanel
    :title="t('account.journey.title')"
    :status="status"
  >
    <AccountRow
      name="journey"
      :value="journey.consent ? undefined : t('account.journey.none')"
      :action="journey.consent ? t('account.edit') : t('account.journey.add')"
    >
      <template
        v-if="journey.consent"
        #value
      >
        <dl>
          <div>
            <dt>{{ t('account.journey.dueDate') }}</dt><dd>{{ readable(journey.dueDate) }}</dd>
          </div>
          <div>
            <dt>{{ t('account.journey.birthDate') }}</dt><dd>{{ readable(journey.birthDate) }}</dd>
          </div>
        </dl>
      </template>
      <form
        novalidate
        @submit.prevent="save"
      >
        <template v-if="!journey.consent">
          <p>{{ t('account.journey.why') }}</p>
          <label class="check">
            <input
              ref="box"
              v-model="accepts"
              type="checkbox"
              name="health"
              aria-describedby="journey-error"
              @change="error = ''"
            >
            <span>{{ t('account.journey.consent') }}</span>
          </label>
          <fieldset>
            <legend>{{ t('account.journey.weekly') }}</legend>
            <label class="check"><input
              v-model="wantsWeekly"
              type="radio"
              name="weekly"
              :value="true"
            > <span>{{ t(weekly === 'WEB_PUSH' ? 'account.journey.weeklyPush' : 'account.journey.weeklyMail') }}</span></label>
            <label class="check"><input
              v-model="wantsWeekly"
              type="radio"
              name="weekly"
              :value="false"
            > <span>{{ t('account.journey.weeklyNone') }}</span></label>
          </fieldset>
        </template>
        <template v-if="journey.consent || accepts">
          <p>{{ t('account.journey.optional') }}</p>
          <div class="dates">
            <div
              v-for="key in ['dueDate', 'birthDate'] as const"
              :key="key"
              class="field"
            >
              <label :for="key">{{ t(`account.journey.${key}`) }}</label>
              <input
                :id="key"
                v-model="draft[key]"
                type="date"
                aria-describedby="journey-error"
                @input="error = ''"
              >
            </div>
          </div>
        </template>
        <p
          id="journey-error"
          class="error"
          role="alert"
        >
          {{ error }}
        </p>
        <AccountNotice
          v-if="problem !== 'invalid'"
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.save')"
          :pending="pending"
          @cancel="close"
        />
      </form>
    </AccountRow>
    <AccountRow
      v-if="journey.consent"
      name="withdraw"
      :label="t('account.journey.agreement')"
      :value="t('account.journey.agreed')"
      :action="t('account.journey.withdraw')"
    >
      <form
        @submit.prevent="withdraw"
      >
        <p>{{ t('account.journey.withdrawText') }}</p>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.journey.withdrawSubmit')"
          :pending="pending"
          @cancel="close"
        />
      </form>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
form { display: grid; gap: .75rem; }
.dates { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); }
.error:not(:empty) { font-weight: 600; }
fieldset { margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
dl { display: grid; gap: .5rem; margin: 0; }
dt { font-weight: 600; }
dd { margin: 0; }
</style>
