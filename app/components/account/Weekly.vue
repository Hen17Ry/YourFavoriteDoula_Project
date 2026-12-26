<script setup lang="ts">
import text from '~~/i18n/pages/semaine.fr.json'
import { getZoneCity } from '#shared/utils/zones'

const { localeProperties } = useI18n()
const { account, refresh, open } = useAccount()
const { pending, problem, minutes, send } = useAuthRequest()
const weekly = computed(() => account.value.mother!.weekly)
const { draft, reset } = useDraft(() => ({ choice: weekly.value?.choice ?? 'EMAIL', weekday: String(weekly.value?.weekday ?? 2), moment: weekly.value?.moment ?? 'MORNING' }))
const status = useStatus()
const error = ref('')

// Le 4 janvier 2027 est un lundi
const dayName = (weekday: number) => new Intl.DateTimeFormat(localeProperties.value.language, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2027, 0, 3 + weekday))
const value = computed(() => weekly.value ? text.summary[weekly.value.choice].replace('{day}', dayName(weekly.value.weekday)) : text.none)

/** Ce que cet appareil permet. Rien n'est demandé avant qu'elle choisisse et enregistre. */
const support = ref<'yes' | 'iphone' | 'no'>('no')
const installed = ref(false), prompt = shallowRef<(Event & { prompt: () => Promise<unknown> }) | null>(null)
function keepPrompt(event: Event) {
  event.preventDefault()
  prompt.value = event as Event & { prompt: () => Promise<unknown> }
}
onMounted(() => {
  installed.value = isInstalled()
  support.value = canNotify() ? 'yes' : isApple() && !installed.value ? 'iphone' : 'no'
  window.addEventListener('beforeinstallprompt', keepPrompt)
})
onBeforeUnmount(() => window.removeEventListener('beforeinstallprompt', keepPrompt))
async function install() {
  await prompt.value?.prompt()
  prompt.value = null
}

/** Demande l'accord de l'appareil, dans le geste même d'enregistrer : Safari le refuse à un autre moment. */
async function subscribe(): Promise<string | null> {
  if (await Notification.requestPermission() !== 'granted') {
    error.value = text.pushRefused
    return null
  }
  try {
    const { pushManager } = await navigator.serviceWorker.ready
    const { endpoint } = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: account.value.mother!.pushKey! })
    return endpoint
  }
  catch {
    error.value = text.pushFailed
    return null
  }
}
async function save() {
  status.value = ''
  error.value = ''
  if (draft.choice === 'WEB_PUSH') {
    const endpoint = await subscribe()
    if (!endpoint) return
    if (!await send('/api/mother/weekly/device', { endpoint })) {
      if (problem.value === 'invalid') error.value = text.pushFailed
      return
    }
  }
  if (!await send('/api/mother/weekly', { ...draft, weekday: Number(draft.weekday) }, 'PUT')) return
  await refresh()
  close()
  status.value = text.saved
}
function close() {
  reset()
  error.value = ''
  open.value = null
}
</script>

<template>
  <AccountPanel
    :title="text.title"
    :status="status"
  >
    <AccountRow
      name="weekly"
      :label="text.label"
      :value="value"
      :action="text.edit"
    >
      <form @submit.prevent="save">
        <p>{{ text.text }}</p>
        <fieldset>
          <legend>{{ text.how }}</legend>
          <label class="check"><input
            v-model="draft.choice"
            type="radio"
            name="choice"
            value="EMAIL"
          > <span>{{ text.email }}</span></label>
          <label
            v-if="account.mother!.pushKey && support === 'yes'"
            class="check"
          ><input
            v-model="draft.choice"
            type="radio"
            name="choice"
            value="WEB_PUSH"
          > <span>{{ text.push }}</span></label>
          <label class="check"><input
            v-model="draft.choice"
            type="radio"
            name="choice"
            value="NONE"
          > <span>{{ text.nothing }}</span></label>
        </fieldset>
        <p v-if="draft.choice === 'WEB_PUSH'">
          {{ text.pushText }}
        </p>
        <p v-else-if="account.mother!.pushKey && support !== 'yes'">
          {{ support === 'iphone' ? text.pushIphone : text.pushNo }}
        </p>
        <div
          v-if="draft.choice !== 'NONE'"
          class="when"
        >
          <div class="field">
            <label for="weekday">{{ text.day }}</label>
            <select
              id="weekday"
              v-model="draft.weekday"
            >
              <option
                v-for="day in 7"
                :key="day"
                :value="String(day)"
              >
                {{ dayName(day) }}
              </option>
            </select>
          </div>
          <div class="field">
            <label for="moment">{{ text.moment }}</label>
            <select
              id="moment"
              v-model="draft.moment"
            >
              <option
                v-for="(name, key) in text.moments"
                :key="key"
                :value="key"
              >
                {{ name }}
              </option>
            </select>
          </div>
          <p>{{ text.zone.replace('{city}', getZoneCity(account.profile.timezone)) }}</p>
        </div>
        <p
          class="error"
          role="alert"
        >
          {{ error }}
        </p>
        <AccountNotice
          v-if="!error"
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="$t('account.save')"
          :pending="pending"
          @cancel="close"
        />
      </form>
    </AccountRow>
    <AccountRow
      name="install"
      :label="text.install"
      :value="installed ? text.installed : text.installText"
      :action="installed ? undefined : text.installHow"
    >
      <button
        v-if="prompt"
        class="btn"
        type="button"
        @click="install"
      >
        {{ text.installAction }}
      </button>
      <h3>{{ text.iphoneTitle }}</h3>
      <ol>
        <li
          v-for="step in text.iphone"
          :key="step"
        >
          {{ step }}
        </li>
      </ol>
      <h3>{{ text.othersTitle }}</h3>
      <ul>
        <li
          v-for="step in text.others"
          :key="step"
        >
          {{ step }}
        </li>
      </ul>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
form, .when { display: grid; gap: .75rem; }
fieldset { margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
.error:not(:empty) { font-weight: 600; }
h3 { margin-top: 1rem; font-size: 1.125rem; font-weight: 600; }
ol { margin: .25rem 0 0; padding-left: 1.25rem; }
li { padding: .25rem 0; }
@media (min-width: 40rem) { .when { grid-template-columns: 1fr 1fr; } .when p { grid-column: 1 / -1; } }
</style>
