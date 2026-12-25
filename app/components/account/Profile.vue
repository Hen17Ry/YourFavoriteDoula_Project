<script setup lang="ts">
import { COUNTRIES, getTimeZones, normalizeTimeZone } from '#shared/utils/places'

const { t, te, locale } = useI18n()
const { account, refresh, open } = useAccount()
const { pending, problem, minutes, send } = useAuthRequest()
const { draft, reset } = useDraft(() => account.value.profile)
const status = useStatus()
const error = ref('')
const firstName = useTemplateRef('firstName')

const names = new Intl.DisplayNames([locale.value], { type: 'region' })
/** « Africa/Porto-Novo » devient « Porto-Novo (Afrique) ». */
function readable(zone: string) {
  const [region = '', ...city] = zone.replaceAll('_', ' ').split('/')
  const key = `account.profile.regions.${region}`
  return city.length ? `${city.join(', ')} (${te(key) ? t(key) : region})` : zone
}
// Calculées à l'ouverture : 249 pays et plus de 400 fuseaux, inutiles avant.
const countries = computed(() => COUNTRIES.map(code => ({ code, name: names.of(code)! })).sort((a, b) => a.name.localeCompare(b.name, locale.value)))
const zones = computed(() => getTimeZones().concat(getTimeZones().includes(draft.timezone) ? [] : [draft.timezone]).map(id => ({ id, name: readable(id) })).sort((a, b) => a.name.localeCompare(b.name)))

const browserZone = ref<string | null>(null)
onMounted(() => {
  browserZone.value = normalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
})

async function save() {
  status.value = ''
  error.value = draft.firstName.trim() && draft.firstName.trim().length <= 50 ? '' : t('account.profile.firstNameError')
  if (error.value) return firstName.value?.focus()
  if (!await send('/api/account/profile', { ...draft }, 'PUT')) return
  await refresh()
  reset()
  open.value = null
  status.value = t('account.saved')
}
</script>

<template>
  <AccountPanel
    :title="t('account.profile.title')"
    :status="status"
  >
    <AccountRow
      name="profile"
      :action="t('account.edit')"
    >
      <template #value>
        <p v-if="open === 'profile'">
          {{ t('account.profile.editing') }}
        </p>
        <dl v-else>
          <div>
            <dt>{{ t('account.profile.firstName') }}</dt><dd>{{ account.profile.firstName }}</dd>
          </div>
          <div>
            <dt>{{ t('account.profile.locale') }}</dt><dd>{{ t(`account.profile.locales.${account.profile.locale}`) }}</dd>
          </div>
          <div>
            <dt>{{ t('account.profile.country') }}</dt><dd>{{ names.of(account.profile.country) }}</dd>
          </div>
          <div>
            <dt>{{ t('account.profile.timezone') }}</dt><dd>{{ readable(account.profile.timezone) }}</dd>
          </div>
        </dl>
      </template>
      <form
        novalidate
        @submit.prevent="save"
      >
        <div class="field">
          <label for="firstName">{{ t('account.profile.firstName') }}</label>
          <input
            id="firstName"
            ref="firstName"
            v-model="draft.firstName"
            autocomplete="given-name"
            required
            :aria-invalid="error ? 'true' : undefined"
            aria-describedby="firstName-error"
            @input="error = ''"
          >
          <p
            id="firstName-error"
            class="error"
            role="alert"
          >
            {{ error }}
          </p>
        </div>
        <div class="field">
          <label for="locale">{{ t('account.profile.locale') }}</label>
          <select
            id="locale"
            v-model="draft.locale"
            aria-describedby="locale-help"
          >
            <option value="FR">
              {{ t('account.profile.locales.FR') }}
            </option>
            <option value="EN">
              {{ t('account.profile.locales.EN') }}
            </option>
          </select>
          <p id="locale-help">
            {{ t('account.profile.localeHelp') }}
          </p>
        </div>
        <div class="field">
          <label for="country">{{ t('account.profile.country') }}</label>
          <select
            id="country"
            v-model="draft.country"
            autocomplete="country"
          >
            <option
              v-for="country in countries"
              :key="country.code"
              :value="country.code"
            >
              {{ country.name }}
            </option>
          </select>
        </div>
        <div class="field">
          <label for="timezone">{{ t('account.profile.timezone') }}</label>
          <select
            id="timezone"
            v-model="draft.timezone"
            aria-describedby="timezone-help"
          >
            <option
              v-for="zone in zones"
              :key="zone.id"
              :value="zone.id"
            >
              {{ zone.name }}
            </option>
          </select>
          <p id="timezone-help">
            {{ t('account.profile.timezoneHelp') }}
          </p>
          <button
            v-if="browserZone && browserZone !== draft.timezone"
            class="lien"
            type="button"
            @click="draft.timezone = browserZone"
          >
            {{ t('account.profile.useBrowser', { zone: readable(browserZone) }) }}
          </button>
        </div>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.save')"
          :pending="pending"
          @cancel="reset(); open = null"
        />
      </form>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
form { display: grid; gap: 1.25rem; }
.field .error { min-height: 0; padding: 0; }
.field .error:not(:empty) { padding-top: .375rem; }
.lien { text-align: left; }
dl { display: grid; gap: .5rem; margin: 0; }
dl > div { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr); gap: .5rem; }
@media (max-width: 47.99rem) { dl > div { grid-template-columns: 5rem minmax(0, 1fr); } }
dt { font-weight: 600; }
dd { margin: 0; }
</style>
