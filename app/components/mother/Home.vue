<script setup lang="ts">
import { HOUR } from '#shared/utils/agenda'
import { formatDate, formatDay, formatMoment, formatTime, getLocalDay } from '#shared/utils/zones'

/** Accueil de la mère, hors pause : sa prochaine étape, trois choses au plus pour la semaine, sa doula. Il change avec sa situation. */
const { t, te } = useI18n()
const { hasDoulas, hasArticles, callMinutes } = useSite()
const [{ data, error, refresh }, { data: rooms, error: failed }] = await Promise.all([useFetch('/api/mother/overview'), useFetch('/api/program')])
const home = useKept(data, error), program = useKept(rooms, failed)
const next = computed(() => home.value.current?.next ?? null)
const clock = useAgendaClock(() => home.value.now, () => home.value.situation.state === 'call' ? [home.value.situation] : next.value ? [next.value] : [], refresh)
const zone = computed(() => home.value.timezone)
/** Aujourd'hui, ou dans moins de trois heures : le rendez-vous passe devant le programme. */
const isEvent = computed(() => next.value !== null && (Date.parse(next.value.startsAt) - clock.value < 3 * HOUR || getLocalDay(Date.parse(next.value.startsAt), zone.value) === getLocalDay(clock.value, zone.value)))
const getLength = (from: string, to: string) => {
  const n = (Date.parse(to) - Date.parse(from)) / 60_000
  return te(`agenda.length.${n}`) ? t(`agenda.length.${n}`) : t('agenda.minutes', { n })
}

interface Banner { title: string, text: string, to?: string, action?: string, join?: string | null }
const lead = computed(() => {
  const { path } = home.value
  return !path ? t('mother.lead') : path.stage === 'after' ? t('mother.path.after', { n: path.weeks }, path.weeks) : path.weeks ? t('mother.path.before', { n: path.weeks }, path.weeks) : t('mother.path.beforeNone')
})
const event = computed<Banner | null>(() => {
  if (!isEvent.value) return null
  const { kind, theme, doula, startsAt, endsAt } = next.value!
  const length = getLength(startsAt, endsAt), at = Date.parse(startsAt)
  const text = kind === 'session' ? theme ? t('mother.event.sessionTheme', { theme, length }) : t('mother.event.session', { length }) : t('mother.event.appointment', { length })
  return { title: at <= clock.value ? t('mother.event.now', { doula }) : t('mother.event.today', { doula, time: formatTime(at, zone.value) }), text: next.value!.joinUrl ? text : `${text} ${t('mother.event.soon')}` }
})
/** Où elle en est dans le programme : une phrase et un seul bouton. */
const module = computed<Banner>(() => {
  const { state, today, next, zone, endsAt } = program.value
  const day = next ? formatDay(Date.parse(next.opensAt), zone) : '', end = endsAt ? formatDate(Date.parse(endsAt), zone) : ''
  if (state === 'active') return { title: today!.title, text: today!.summary ?? '', to: `/espace/programme/${today!.slug}`, action: t(today!.isStarted ? 'program.resume' : 'program.start') }
  const text = state === 'waiting'
    ? next ? t('program.now.waiting', { day }) : t('program.now.preparing')
    : state === 'rest' ? next ? t('program.now.rest', { module: next.title, day }) : t('program.now.restNoDate') : t(`program.now.${state}`, { day: end, n: callMinutes.value })
  return { title: t(`program.now.${state}Title`), text, ...state === 'suspended' ? { to: '/espace/achats', action: t('mother.see') } : state === 'none' ? { to: '/reserver', action: t('program.now.call') } : { to: '/espace/programme', action: t('mother.seeProgram') } }
})
const state = computed<Banner | null>(() => {
  const { situation } = home.value
  const say = (key: string, values = {}) => t(`mother.state.${situation.state}.${key}`, values)
  if (situation.state === 'care') return null
  if (situation.state === 'proposal') return { title: say('title'), text: say('text', { offer: situation.offer, doula: situation.doula, day: formatDate(Date.parse(situation.expiresAt), zone.value) }), action: say('action') }
  if (situation.state === 'call') return { title: say('title', { doula: situation.doula, when: formatMoment(Date.parse(situation.startsAt), situation.timezone) }), text: say(situation.channel === 'VIDEO' ? 'video' : 'phone', { doula: situation.doula }), action: say('action'), to: '/espace/rendez-vous/appel', join: situation.joinUrl }
  if (situation.state === 'ended') return { title: say('title'), text: say('text', { day: formatDate(Date.parse(situation.endedAt), zone.value) }), action: say('action'), to: '/espace/carnet' }
  return { title: say('title'), text: say('text', { n: callMinutes.value, doula: situation.state === 'called' ? situation.doula : '' }), action: say('action'), to: '/reserver' }
})
const banner = computed(() => state.value ?? event.value ?? module.value)

/** Trois choses au plus, dans l'ordre du temps : ce qui a une heure d'abord. */
interface Line { key: string, title: string, text: string, to: string, icon: string, tint: 'rose' | 'lilas' | 'brume' | 'abricot' | 'sauge' | 'beurre' }
const lines = computed<Line[]>(() => {
  const { current, notebook, weekly } = home.value
  const list: (Line | false | null)[] = [
    !isEvent.value && next.value && { key: 'event', title: t(`mother.rows.${next.value.kind}`, { doula: next.value.doula }), text: formatMoment(Date.parse(next.value.startsAt), zone.value), to: '/espace/rendez-vous', icon: 'camera', tint: 'rose' },
    isEvent.value && program.value.state === 'active' && { key: 'module', title: t(program.value.today!.isStarted ? 'mother.rows.module' : 'mother.rows.moduleNew', { title: module.value.title }), text: module.value.text, to: module.value.to!, icon: 'path', tint: 'lilas' },
    notebook?.kind === 'visit' && { key: 'visit', title: t('mother.rows.visit'), text: formatMoment(Date.parse(notebook.startsAt!), notebook.timezone!), to: `/espace/rendez-vous/medicaux/${notebook.id}`, icon: 'calendar-check', tint: 'sauge' },
    current !== null && current.toBook > 0 && { key: 'book', title: t('mother.rows.book', { doula: current.doula }), text: t('mother.rows.bookText', { n: current.toBook }, current.toBook), to: '/espace/rendez-vous', icon: 'calendar', tint: 'beurre' },
    (notebook?.kind === 'birth' || notebook?.kind === 'after') && { key: 'plan', title: t(`mother.rows.${notebook.kind}`), text: t(`mother.rows.${notebook.kind}Text`), to: `/espace/carnet/${notebook.kind === 'birth' ? 'naissance' : 'apres'}`, icon: 'notebook', tint: 'abricot' },
    weekly !== null && weekly.state !== 'message' && { key: 'weekly', title: t(`mother.rows.${weekly.state}`), text: t(`mother.rows.${weekly.state}Text`), to: `/espace/compte?ouvrir=${weekly.state === 'date' ? 'dates' : 'semaine'}`, icon: 'mail', tint: 'brume' },
  ]
  return list.filter(line => !!line).slice(0, 3)
})

const { pending, problem, minutes, send } = useAuthRequest()
async function openProposal() {
  const answer = await send<{ to: string }>('/api/mother/open')
  if (answer) await openPage(answer.to)
  else if (problem.value === 'expired') await refresh()
}
const addToCalendar = () => {
  const { id, moves, startsAt, endsAt } = next.value!
  downloadEvent({ id, moves, startsAt, endsAt, title: t('agenda.event'), description: t('agenda.eventText') })
}
</script>

<template>
  <div>
    <UiTop
      :title="t('mother.hello', { name: home.firstName })"
      :text="lead"
    />
    <p
      v-if="home.isLate && program.state !== 'suspended'"
      class="notice late"
    >
      {{ t('mother.late') }} <NuxtLink
        class="lien"
        to="/espace/achats"
      >{{ t('mother.see') }}</NuxtLink>
    </p>
    <MotherBanner
      :title="banner.title"
      :text="banner.text"
      :at="home.path?.at"
    >
      <div class="actions">
        <template v-if="event && !state">
          <a
            v-if="next!.joinUrl"
            class="btn"
            :href="next!.joinUrl"
          ><span
            class="icon icon-camera"
            aria-hidden="true"
          />{{ t(`mother.event.join${next!.kind}`) }}</a>
          <NuxtLink
            v-else
            class="btn"
            to="/espace/rendez-vous"
          >{{ t('mother.seeAgenda') }}</NuxtLink>
          <button
            class="btn line"
            type="button"
            @click="addToCalendar"
          >
            {{ t('mother.event.calendar') }}
          </button>
        </template>
        <a
          v-else-if="banner.join"
          class="btn"
          :href="banner.join"
        ><span
          class="icon icon-camera"
          aria-hidden="true"
        />{{ t('agenda.join') }}</a>
        <NuxtLink
          v-else-if="banner.to"
          class="btn"
          :class="{ line: home.situation.state === 'called' }"
          :to="banner.to"
        >{{ banner.action }}</NuxtLink>
        <button
          v-else
          class="btn"
          type="button"
          :aria-disabled="pending"
          :aria-busy="pending"
          @click="openProposal"
        >
          {{ banner.action }}
        </button>
      </div>
      <AccountNotice
        :problem="problem === 'expired' ? null : problem"
        :minutes="minutes"
      />
    </MotherBanner>
    <UiSteps class="steps" />
    <div class="cols">
      <div class="stack-l">
        <section aria-labelledby="semaine">
          <h2 id="semaine">
            {{ t(home.current ? 'mother.week' : home.situation.state === 'ended' ? 'mother.afterwards' : 'mother.meantime') }}
          </h2>
          <div class="rows">
            <template v-if="home.current">
              <UiRow
                v-for="{ key, ...line } in lines"
                :key="key"
                v-bind="line"
              />
              <p v-if="!lines.length">
                {{ t('mother.weekNone') }}
              </p>
            </template>
            <template v-else>
              <UiRow
                v-if="home.situation.state === 'ended'"
                :title="t('mother.state.ended.again')"
                :text="t('mother.againText', { n: callMinutes })"
                to="/reserver"
                icon="phone"
                tint="rose"
              />
              <UiRow
                :title="t('mother.how')"
                :text="t('mother.howText')"
                to="/espace/aide"
                icon="path"
                tint="lilas"
              />
              <UiRow
                v-if="hasDoulas"
                :title="t('mother.doulas')"
                :text="t('mother.doulasText')"
                to="/doulas"
                icon="clients"
                tint="abricot"
              />
              <UiRow
                v-if="hasArticles && home.situation.state !== 'ended'"
                :title="t('mother.articles')"
                :text="t('mother.articlesText')"
                to="/articles"
                icon="contents"
                tint="sauge"
              />
            </template>
          </div>
        </section>
        <MotherWeekly
          v-if="home.weekly?.state === 'message'"
          :weekly="home.weekly"
        />
      </div>
      <MotherReply
        v-if="home.current"
        :doula="home.current.doula"
        :unread="home.current.unread"
      />
      <section
        v-else
        aria-labelledby="doute"
      >
        <h2 id="doute">
          {{ t('program.doubt') }}
        </h2>
        <a
          class="lien"
          href="/signes-alerte"
        >{{ t('program.alert') }}</a>
      </section>
    </div>
    <LazyInstallHint />
  </div>
</template>

<style scoped>
.late { margin: 0 0 1.25rem; }
.steps { margin-top: 1.25rem; }
</style>
