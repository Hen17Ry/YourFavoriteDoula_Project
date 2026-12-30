<script setup lang="ts">
import { buildCalendar, firstNameSchema, phoneSchema } from '#shared/utils/calls'
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'public' })
const { t } = useI18n()
const { contact, callMinutes } = useSite()
usePublicPage({ title: () => `${t('site.booking.title')} · ${t('home.title')}`, description: () => t('site.booking.description', { n: callMinutes.value }) })

// Une mère connectée retrouve son prénom et son adresse. Une panne ici ne bloque personne.
const request = useRequestFetch()
const { data: known } = await useAsyncData('booking-known', async () => {
  const { stage, role } = await getStatus().catch(() => ({ stage: null, role: null }))
  if (stage !== 'full' || role !== 'MOTHER') return null
  const account = await request('/api/account').catch(() => null)
  return account && { firstName: account.profile.firstName, email: account.email }
})

const { data, status, refresh } = await useFetch('/api/calls/slots', { server: false, lazy: true })
// Une seule doula : rien ne parle du choix. À partir de deux, la mère choisit l'heure, et sa doula si elle veut.
const doulas = computed(() => data.value?.doulas ?? [])
const isTeam = computed(() => doulas.value.length > 1)
const wanted = ref('')
const choosing = ref(false)
/** Portraits et langues, publiés. Une panne ici n'empêche pas de réserver. */
const { data: profiles } = useFetch('/api/content/doulas', { key: 'doulas', server: false, lazy: true })
const profileOf = (id: string) => profiles.value?.find(profile => profile.id === id)
const only = computed(() => doulas.value.length === 1 ? profileOf(doulas.value[0]!.id) : undefined)
const free = computed(() => (data.value?.slots ?? []).filter(({ doulas: list }) => !wanted.value || list.some(index => doulas.value[index]!.id === wanted.value)))
const slots = computed(() => free.value.map(({ at }) => at))
const zone = ref('Europe/Paris')
const slot = ref('')
const channel = ref<'VIDEO' | 'PHONE'>('VIDEO')
/** Celle qui prendra l'appel : la sienne, ou la moins occupée cette semaine-là. Le serveur les a déjà rangées. */
const doula = computed(() => {
  const index = free.value.find(({ at }) => at === slot.value)?.doulas[0]
  return doulas.value.find(({ id }) => id === wanted.value) ?? (index === undefined ? null : doulas.value[index]!)
})
const team = useTemplateRef('team')
async function choose() {
  choosing.value = true
  await nextTick()
  team.value?.querySelector('input')?.focus()
}
// Une heure que cette doula n'a pas ne peut pas rester choisie
watch(slots, (list) => {
  if (slot.value && !list.includes(slot.value)) slot.value = ''
})
const when = computed(() => slot.value && formatMoment(Date.parse(slot.value), zone.value))
const ready = ref(false)
onMounted(() => {
  zone.value = getBrowserZone()
  ready.value = true
})

const { pending, problem, minutes, details, send } = useAuthRequest()
/** Heure prise entre-temps, encore libre chez une autre : on le propose, la mère décide. */
const other = shallowRef<{ id: string, firstName: string } | null>(null)
const offer = useTemplateRef('offer')
watch([slot, wanted], () => {
  other.value = null
})
const errors = reactive({ slot: '', firstName: '', email: '', phone: '' })
const picker = useTemplateRef('picker'), firstName = useTemplateRef('firstName'), email = useTemplateRef('email'), phone = useTemplateRef('phone'), trap = useTemplateRef('trap')
const page = useTemplateRef('page')
const done = shallowRef<{ id: string, firstName: string, email: string, startsAt: string, zone: string, channel: 'VIDEO' | 'PHONE', doula: string, isTeam: boolean } | null>(null)

async function submit() {
  if (pending.value) return
  const values = { firstName: firstName.value!.read(), email: email.value!.read(), phone: phone.value?.read() ?? '' }
  errors.slot = slot.value ? '' : t('site.booking.pick')
  errors.firstName = firstNameSchema.safeParse(values.firstName).success ? '' : t('site.booking.firstNameError')
  errors.email = /^\S+@\S+\.\S+$/.test(values.email) ? '' : t('site.booking.emailError')
  errors.phone = channel.value === 'VIDEO' || (phoneSchema.safeParse(values.phone).success && /^\+|^00/.test(values.phone)) ? '' : t('site.booking.phoneError')
  if (errors.slot) return picker.value?.focus()
  if (errors.firstName) return firstName.value!.focus()
  if (errors.email) return email.value!.focus()
  if (errors.phone) return phone.value!.focus()

  const taker = other.value ?? doula.value!
  const chosen = { startsAt: slot.value, zone: zone.value, channel: channel.value, doula: taker.firstName, isTeam: isTeam.value }
  const result = await send<{ id: string }>('/api/calls/book', {
    startsAt: chosen.startsAt, doulaId: taker.id, firstName: values.firstName, email: values.email, timezone: chosen.zone,
    phone: chosen.channel === 'PHONE' ? values.phone.replace(/^00/, '+') : null, website: trap.value!.value,
  })
  if (result) {
    done.value = { ...chosen, id: result.id, firstName: values.firstName, email: values.email }
    await nextTick()
    page.value?.focusTitle()
  }
  else if (problem.value === 'other') {
    other.value = details.value.doula ?? null
    await nextTick()
    offer.value?.focus()
  }
  else if (problem.value === 'taken' || problem.value === 'full') {
    slot.value = ''
    other.value = null
    await refresh()
    await nextTick()
    picker.value?.focus()
  }
}

async function pickAgain() {
  slot.value = ''
  problem.value = null
  await refresh()
  await nextTick()
  picker.value?.focus()
}

const doneWhen = computed(() => done.value ? { when: formatMoment(Date.parse(done.value.startsAt), done.value.zone), city: getZoneCity(done.value.zone) } : { when: '', city: '' })
function addToCalendar() {
  const { id, startsAt, channel } = done.value!
  const start = new Date(startsAt)
  const file = buildCalendar({ uid: id, startsAt: start, endsAt: new Date(start.getTime() + callMinutes.value * 60_000), title: t('call.event'), description: t(channel === 'PHONE' ? 'call.eventPhone' : 'call.eventVideo', { n: callMinutes.value }) })
  const url = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'appel.ics' })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
</script>

<template>
  <PublicPage
    ref="page"
    :title="done ? t('site.booking.done.title', { name: done.firstName }) : t('site.booking.title')"
    :lead="done ? t('site.booking.done.lead', doneWhen) : t('site.booking.lead', { n: callMinutes })"
  >
    <div
      v-if="done"
      class="done"
    >
      <div>
        <p v-if="done.isTeam">
          <strong>{{ t('site.booking.with', { doula: done.doula }) }}</strong>
        </p>
        <p>{{ t('site.booking.done.mail', { email: done.email }) }}</p>
        <button
          class="btn"
          type="button"
          @click="addToCalendar"
        >
          {{ t('site.booking.done.calendar') }}
        </button>
        <p>{{ t('site.booking.done.remind') }} {{ t('site.booking.done.change') }}</p>
      </div>
      <div class="next">
        <h2>{{ t('site.booking.done.next') }}</h2>
        <ol>
          <li>{{ done.channel === 'VIDEO' ? t('site.booking.done.steps.video') : done.isTeam ? t('site.booking.done.steps.phoneWith', { doula: done.doula }) : t('site.booking.done.steps.phone') }}</li>
          <li>{{ t('site.booking.done.steps.talk') }}</li>
          <li>{{ t('site.booking.done.steps.after') }}</li>
        </ol>
      </div>
    </div>
    <!-- Un vrai formulaire : la touche Entrée réserve, et le navigateur propose ce qu'il connaît. -->
    <form
      v-else
      class="book"
      novalidate
      @submit.prevent="submit"
    >
      <div class="when">
        <noscript>{{ t('site.booking.noscript') }}</noscript>
        <p
          v-if="problem === 'taken' && slots.length"
          class="notice"
          role="alert"
        >
          {{ t('site.booking.taken') }}
        </p>
        <div
          v-if="!ready || status === 'idle' || (status === 'pending' && !data)"
          class="wait"
          role="status"
        >
          {{ t('site.booking.loading') }}
        </div>
        <div
          v-else-if="status === 'error'"
          class="none"
          role="alert"
        >
          <p>{{ t('site.booking.failed') }}</p>
          <button
            class="btn"
            type="button"
            @click="refresh()"
          >
            {{ t('site.booking.none.retry') }}
          </button>
        </div>
        <div
          v-else-if="!data?.slots.length"
          class="none"
        >
          <h2>{{ t('site.booking.none.title') }}</h2>
          <p>{{ t('site.booking.none.text') }}</p>
          <template v-if="contact">
            <p>{{ t('site.booking.none.write') }}</p>
            <a
              class="btn"
              :href="`mailto:${contact}`"
            >{{ t('site.booking.none.email') }}</a>
          </template>
          <p>{{ t('site.booking.none.program') }}</p>
          <NuxtLink
            :class="contact ? 'lien' : 'btn'"
            to="/#programme"
          >{{ t('site.booking.none.programLink') }}</NuxtLink>
        </div>
        <template v-else>
          <div
            v-if="isTeam"
            class="team"
          >
            <template v-if="!choosing">
              <p>{{ t('site.booking.anyone') }}</p>
              <button
                class="lien"
                type="button"
                @click="choose"
              >
                {{ t('site.booking.choose') }}
              </button>
            </template>
            <fieldset
              v-else
              ref="team"
            >
              <legend>{{ t('site.booking.doula') }}</legend>
              <label
                v-for="item in [{ id: '', firstName: t('site.booking.any') }, ...doulas]"
                :key="item.id"
              >
                <input
                  v-model="wanted"
                  type="radio"
                  name="doula"
                  :value="item.id"
                >
                <BookingFace
                  :name="item.firstName"
                  :profile="profileOf(item.id)"
                />
              </label>
            </fieldset>
          </div>
          <BookingFace
            v-else-if="only"
            :name="only.firstName"
            :profile="only"
          />
          <BookingSlotPicker
            ref="picker"
            v-model:slot="slot"
            v-model:zone="zone"
            :slots="slots"
            @update:slot="errors.slot = ''"
          />
          <p
            class="error"
            role="alert"
          >
            {{ errors.slot }}
          </p>
        </template>
      </div>
      <div
        v-show="data?.slots.length"
        class="who"
      >
        <h2>{{ t('site.booking.you') }}</h2>
        <FormField
          ref="firstName"
          kind="text"
          name="firstName"
          autocomplete="given-name"
          required
          :label="t('site.booking.firstName')"
          :initial="known?.firstName"
          :error="errors.firstName"
          @input="errors.firstName = ''"
        />
        <FormField
          ref="email"
          kind="email"
          name="email"
          required
          :label="t('site.booking.email')"
          :initial="known?.email"
          :error="errors.email"
          @input="errors.email = ''"
        />
        <fieldset>
          <legend>{{ t('site.booking.channel') }}</legend>
          <label
            v-for="item in (['VIDEO', 'PHONE'] as const)"
            :key="item"
          >
            <input
              v-model="channel"
              type="radio"
              name="channel"
              :value="item"
            >
            <span>{{ t(item === 'VIDEO' ? 'site.booking.video' : 'site.booking.phoneChoice') }}</span>
          </label>
        </fieldset>
        <FormField
          v-if="channel === 'PHONE'"
          ref="phone"
          kind="tel"
          name="phone"
          required
          :label="t('site.booking.phone')"
          :placeholder="t('site.booking.phoneHelp')"
          :error="errors.phone"
          @input="errors.phone = ''"
        />
        <!-- Invisible pour tout le monde, lecteurs d'écran compris : seul un robot le remplit. -->
        <div
          class="trap"
          aria-hidden="true"
        >
          <label for="website">{{ t('site.booking.trap') }}</label>
          <input
            id="website"
            ref="trap"
            name="website"
            type="text"
            tabindex="-1"
            autocomplete="off"
          >
        </div>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
        <div
          v-if="other"
          ref="offer"
          class="notice"
          tabindex="-1"
          role="alert"
        >
          <p>{{ t('site.booking.other', { doula: doula?.firstName ?? '', other: other.firstName }) }}</p>
          <button
            class="lien"
            type="button"
            @click="pickAgain"
          >
            {{ t('site.booking.otherHour') }}
          </button>
        </div>
        <p
          v-else-if="isTeam && doula"
          class="with"
          role="status"
        >
          {{ t('site.booking.with', { doula: doula.firstName }) }}
        </p>
        <button
          class="btn"
          :aria-disabled="pending"
        >
          {{ pending ? t('site.booking.sending') : other ? t('site.booking.submitWith', { doula: other.firstName }) : when ? t('site.booking.submit', { when }) : t('site.booking.submitEmpty') }}
        </button>
        <p class="privacy">
          {{ t('site.booking.privacy') }}
          <a
            class="lien"
            href="/confidentialite"
          >{{ t('site.booking.privacyLink') }}</a>
        </p>
      </div>
    </form>
  </PublicPage>
</template>

<style scoped>
.when, .who, .done > div { padding: 2rem 1.25rem; }
.when { padding-bottom: .5rem; }
.error { min-height: 1.75rem; padding-top: .375rem; font-weight: 600; }
.wait { min-height: 24rem; font-weight: 600; }
.none { display: grid; gap: 1rem; justify-items: start; padding-bottom: 2rem; }
h2 { margin-bottom: 1rem; font-size: 1.75rem; }
.none h2 { margin: 0; }
.who { background: var(--rose-peche); }
fieldset { display: grid; grid-template-columns: 1fr 1fr; gap: .625rem; min-width: 0; margin: 0 0 1.25rem; padding: 0; border: 0; }
legend { margin-bottom: .375rem; padding: 0; font-weight: 600; }
fieldset label { position: relative; }
fieldset input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
fieldset span { display: grid; place-content: center; min-height: 3.25rem; padding: .25rem .5rem; font-weight: 600; text-align: center; background: var(--craie); border: 2px solid var(--action); border-radius: 2px; }
fieldset input:checked + span { background: var(--action); color: var(--craie); }
fieldset input:focus-visible + span { outline: 3px solid var(--encre); outline-offset: 3px; }
.trap { position: absolute; left: -200vw; width: 1px; height: 1px; overflow: hidden; }
.who .btn { width: 100%; }
.team { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1.25rem; margin-bottom: .75rem; }
.with { margin-bottom: 1rem; font-size: 1.1875rem; font-weight: 600; }
.who .notice { outline: none; }
.privacy { margin-top: 1rem; }
.done > div:first-child { display: grid; gap: 1.5rem; justify-items: start; align-content: start; font-size: 1.1875rem; }
.next { background: var(--sauge); }
ol { margin: 0; padding: 0; list-style: none; counter-reset: etape; }
li { display: grid; grid-template-columns: 2.25rem 1fr; padding: .875rem 0; border-top: 2px solid var(--craie); font-size: 1.1875rem; font-weight: 500; counter-increment: etape; }
li::before { content: counter(etape); font-weight: 700; }
@media (min-width: 40rem) { .when, .who, .done > div { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .book, .done { display: grid; grid-template-columns: 7fr 5fr; }
  .when, .who, .done > div { padding: 3.5rem 3.5rem 4rem; }
}
</style>
