<script setup lang="ts">
import { setupSchema } from '#shared/utils/admin'
import { meetingUrlSchema, weeklyHoursSchema } from '#shared/utils/calls'
import { formatMinute } from '#shared/utils/zones'

/** Dernière étape de l'invitation : tout sur un écran, puis la doula est réservable. */
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.setup.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error } = await useFetch('/api/doula/calendar')
const calendar = useKept(data, error)
if (calendar.value.ready) await navigateTo('/doula')

const { list, readable } = useZones()
const zone = ref(calendar.value.timezone)
// Le serveur et les navigateurs ne connaissent pas tout à fait les mêmes fuseaux : la liste vient du navigateur
const zones = shallowRef([{ id: zone.value, name: readable(zone.value) }])
const old = calendar.value.hours
const keep = ref(old.length > 0)
const days = ref<number[]>([])
const from = ref(540), to = ref(720)
const url = ref(calendar.value.settings.meetingUrl ?? '')
onMounted(() => {
  // De retour, elle garde le fuseau de son compte ; la première fois, celui de cet appareil
  if (!old.length) zone.value = getBrowserZone()
  zones.value = list(zone.value)
})
const hours = computed(() => keep.value ? old : [...days.value].sort().map(weekday => ({ weekday, startMinute: from.value, endMinute: to.value })))
const describe = (range: typeof old[number]) => `${t(`doula.hours.days.${range.weekday}`)}, ${t('doula.hours.range', { from: formatMinute(range.startMinute), to: range.endMinute === 1440 ? t('doula.hours.midnight') : formatMinute(range.endMinute) })}`

const errors = reactive({ hours: '', url: '' })
const link = useTemplateRef('link'), first = useTemplateRef('first')
// Après dix minutes sur cette page, le code est redemandé, puis l'envoi repart tout seul
const check = useTemplateRef('check')
const { pending, problem, minutes, send } = useAuthRequest(() => check.value!.ask())
async function submit() {
  errors.hours = !hours.value.length ? t('doula.setup.daysError') : weeklyHoursSchema.safeParse(hours.value).success ? '' : t('doula.hours.rangeError')
  errors.url = meetingUrlSchema.safeParse(url.value).success ? '' : t('doula.hours.linkError')
  if (errors.hours) return first.value?.focus()
  if (errors.url) return link.value?.focus()
  const setup = setupSchema.parse({ timezone: zone.value, hours: hours.value, meetingUrl: url.value })
  // « expired » : déjà enregistré dans un autre onglet
  if (await send('/api/doula/setup', setup) || problem.value === 'expired') await navigateTo('/doula')
}
</script>

<template>
  <SpaceShell home="/doula">
    <h1>{{ t('doula.setup.title') }}</h1>
    <p class="lead">
      {{ t('doula.setup.text') }}
    </p>
    <form
      novalidate
      @submit.prevent="submit"
    >
      <section>
        <h2>{{ t('doula.setup.zone') }}</h2>
        <div class="field">
          <label for="zone">{{ t('site.booking.zoneLabel') }}</label>
          <select
            id="zone"
            v-model="zone"
          >
            <option
              v-for="item in zones"
              :key="item.id"
              :value="item.id"
            >
              {{ item.name }}
            </option>
          </select>
        </div>
      </section>
      <section>
        <h2
          ref="first"
          tabindex="-1"
        >
          {{ t('doula.setup.hours') }}
        </h2>
        <template v-if="old.length">
          <label class="check">
            <input
              v-model="keep"
              type="checkbox"
            >
            <span>{{ t('doula.setup.keep') }}</span>
          </label>
          <ul v-if="keep">
            <li
              v-for="(range, index) in old"
              :key="index"
            >
              {{ describe(range) }}
            </li>
          </ul>
        </template>
        <template v-if="!keep">
          <fieldset>
            <legend>{{ t('doula.setup.days') }}</legend>
            <label
              v-for="day in 7"
              :key="day"
              class="check"
            >
              <input
                v-model="days"
                type="checkbox"
                :value="day"
                @change="errors.hours = ''"
              >
              <span>{{ t(`doula.hours.days.${day}`) }}</span>
            </label>
          </fieldset>
          <CalendarTimeRange
            v-model:from="from"
            v-model:to="to"
          />
          <p>{{ t('doula.setup.later') }}</p>
        </template>
        <p
          class="problem"
          role="alert"
        >
          {{ errors.hours }}
        </p>
      </section>
      <section>
        <h2>{{ t('doula.hours.link') }}</h2>
        <div class="field">
          <label for="url">{{ t('doula.setup.url') }}</label>
          <input
            id="url"
            ref="link"
            v-model="url"
            type="url"
            inputmode="url"
            autocomplete="off"
            placeholder="https://"
            required
            :aria-invalid="errors.url ? 'true' : undefined"
            aria-describedby="url-help url-error"
            @input="errors.url = ''"
          >
          <p id="url-help">
            {{ t('doula.hours.linkHelp') }}
          </p>
          <p
            id="url-error"
            class="problem"
            role="alert"
          >
            {{ errors.url }}
          </p>
        </div>
      </section>
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
      <button
        class="btn"
        :aria-disabled="pending"
      >
        {{ pending ? t('account.saving') : t('doula.setup.submit') }}
      </button>
    </form>
    <AccountIdentity ref="check" />
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.lead { margin-top: .5rem; }
form { display: grid; gap: 1.5rem; max-width: 46rem; margin-top: 1.5rem; }
section { display: grid; gap: 1rem; padding: 1.5rem 1.25rem; background: linear-gradient(var(--aube), var(--craie) 9rem); border-bottom: 12px solid var(--rose); }
h2 { font-size: 1.5rem; outline: none; }
fieldset { display: grid; grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr)); min-width: 0; margin: 0; padding: 0; border: 0; }
legend { margin-bottom: .25rem; padding: 0; font-weight: 600; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
.btn { justify-self: start; }
@media (max-width: 39.99rem) { .btn { width: 100%; } }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } section { padding: 2rem; } }
</style>
