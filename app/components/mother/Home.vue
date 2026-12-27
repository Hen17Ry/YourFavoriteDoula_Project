<script setup lang="ts">
import { HOUR } from '#shared/utils/agenda'
import { formatDate, formatDay, formatMoment } from '#shared/utils/zones'

/** Accueil de la mère, hors pause. */
const { t } = useI18n()

const [{ data, error, refresh }, { data: rooms, error: failed }] = await Promise.all([useFetch('/api/mother/overview'), useFetch('/api/program')])
const home = useKept(data, error), program = useKept(rooms, failed)
const next = computed(() => home.value.current?.next ?? null)
const clock = useAgendaClock(() => home.value.now, () => next.value ? [next.value] : [], refresh)
/** Une séance ou un rendez-vous dans moins de trois heures passe devant le module. */
const isSoon = computed(() => next.value !== null && Date.parse(next.value.startsAt) - clock.value < 3 * HOUR)
const when = computed(() => next.value ? formatMoment(Date.parse(next.value.startsAt), home.value.timezone) : '')
/** Où elle en est dans le programme : une phrase et un seul bouton. */
const module = computed(() => {
  const { state, today, next, zone, endsAt } = program.value
  const day = next ? formatDay(Date.parse(next.opensAt), zone) : '', end = endsAt ? formatDate(Date.parse(endsAt), zone) : ''
  if (state === 'active') return { slug: today!.slug, title: today!.title, text: today!.summary ?? '', to: `/espace/programme/${today!.slug}`, action: t(today!.isStarted ? 'program.resume' : 'program.start') }
  const slug = (next && state !== 'done' ? program.value.modules.find(({ title }) => title === next.title)?.slug : null) ?? 'preparer-l-apres'
  const text = state === 'waiting'
    ? next ? t('program.now.waiting', { day }) : t('program.now.preparing')
    : state === 'rest'
      ? next ? t('program.now.rest', { module: next.title, day }) : t('program.now.restNoDate')
      : state === 'none' ? t('program.now.none') : t(`program.now.${state}`, { day: end })
  const link = state === 'none' ? { to: '/reserver', action: t('program.now.call') } : state === 'suspended' ? { to: '/espace/achats', action: t('mother.see') } : { to: '', action: '' }
  return { slug, title: t(`program.now.${state}Title`), text, ...link }
})
/** Son carnet : une seule idée à la fois, choisie par le serveur. */
const notebookPath = computed(() => {
  const { kind, id } = home.value.notebook ?? {}
  return kind === 'visit' ? `/espace/carnet/rendez-vous/${id}` : kind === 'birth' ? '/espace/carnet/naissance' : kind === 'after' ? '/espace/carnet/apres' : '/espace/carnet'
})
/** Une seule action principale : le moment qui approche, sinon le module. */
const now = computed(() => {
  if (!isSoon.value) return { ...module.value, joinUrl: null }
  const { kind, theme, doula, startsAt, joinUrl } = next.value!
  const slug = program.value.modules.find(({ title }) => title === theme)?.slug ?? 'preparer-l-apres'
  const text = [theme ? `${theme}.` : '', t('mother.soonText', { when: when.value.replace(/^./, first => first.toUpperCase()), doula }), joinUrl ? '' : t('agenda.joinSoon')].filter(Boolean).join(' ')
  return { slug, title: t(`mother.${Date.parse(startsAt) > clock.value ? 'soon' : 'nowOn'}.${kind}`), text, joinUrl, to: '/espace/rendez-vous', action: t('mother.seeAgenda') }
})
</script>

<template>
  <div>
    <div class="hello">
      <h1>{{ t('mother.hello', { name: home.firstName }) }}</h1>
      <ProgramLightSwitch />
    </div>
    <div class="layout">
      <section
        class="today"
        aria-labelledby="today"
      >
        <ProgramRoom
          :key="now.slug"
          class="picture"
          :slug="(now.slug as 'nourrir-bebe')"
          :closed="!isSoon && program.state !== 'active' && program.state !== 'done'"
          eager
        />
        <div class="words">
          <h2 id="today">
            {{ now.title }}
          </h2>
          <p>{{ now.text }}</p>
          <a
            v-if="now.joinUrl"
            class="btn"
            :href="now.joinUrl"
            target="_blank"
            rel="noopener noreferrer"
          >{{ t('agenda.join') }}</a>
          <NuxtLink
            v-else-if="now.to"
            class="btn"
            :to="now.to"
          >{{ now.action }}</NuxtLink>
        </div>
      </section>
      <div class="side">
        <p
          v-if="home.isLate && program.state !== 'suspended'"
          class="notice"
        >
          {{ t('mother.late') }} <NuxtLink
            class="lien"
            to="/espace/achats"
          >{{ t('mother.see') }}</NuxtLink>
        </p>
        <section
          v-if="next && !isSoon"
          class="line"
        >
          <h2>{{ t('mother.next') }}</h2>
          <AgendaMoment
            :key="next.id + next.startsAt"
            :starts-at="next.startsAt"
            :ends-at="next.endsAt"
            :zone="home.timezone"
            :title="next.theme ?? t('agenda.with', { doula: next.doula })"
            :note="next.theme ? t('agenda.withLow', { doula: next.doula }) : undefined"
          >
            <NuxtLink
              class="lien"
              to="/espace/rendez-vous"
            >{{ t('mother.seeAgenda') }}</NuxtLink>
          </AgendaMoment>
        </section>
        <section
          v-if="home.notebook"
          class="line"
        >
          <h2>{{ t('mother.notebook.title') }}</h2>
          <p>{{ t(`mother.notebook.${home.notebook.kind}`, { when: home.notebook.startsAt ? formatMoment(Date.parse(home.notebook.startsAt), home.notebook.timezone!) : '' }) }}</p>
          <NuxtLink
            class="lien"
            :to="notebookPath"
          >{{ t(`mother.notebook.${home.notebook.kind}Link`) }}</NuxtLink>
        </section>
        <MotherWeekly
          v-if="home.weekly"
          class="line"
          :weekly="home.weekly"
        />
        <section
          v-if="isSoon && program.state === 'active'"
          class="line"
        >
          <h2>{{ t('mother.module') }}</h2>
          <NuxtLink
            class="lien"
            :to="module.to"
          >{{ module.title }}</NuxtLink>
        </section>
        <section
          v-if="home.current"
          class="line"
        >
          <h2>{{ t('mother.messages') }}</h2>
          <p v-if="home.current.unread">
            {{ t('mother.unread', { n: home.current.unread }, home.current.unread) }}
          </p>
          <NuxtLink
            class="lien"
            to="/espace/messages"
          >{{ home.current.unread ? t('mother.read') : t('mother.write', { doula: home.current.doula }) }}</NuxtLink>
        </section>
        <LazyInstallHint />
        <section class="line">
          <h2>{{ t('program.doubt') }}</h2>
          <a
            class="lien"
            href="/signes-alerte"
          >{{ t('program.alert') }}</a>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hello { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; }
h1 { font-size: 1.75rem; }
h2 { font-size: 1.5rem; }
.layout { display: grid; gap: 1.5rem; margin-top: 1rem; }
/* La fenêtre d'aujourd'hui, éclairée, posée sur son appui */
.today { margin-inline: -1.25rem; background: linear-gradient(var(--aube), var(--craie)); border-bottom: 12px solid var(--rose); }
.picture { --vue: 74%; --haut: -4.5rem; height: 15rem; }
.words { padding: 1.25rem 1.25rem 1.5rem; }
.words h2 { font-size: 1.875rem; }
.words p { margin-top: .5rem; font-size: 1.125rem; }
.words .btn { width: 100%; max-width: 24rem; margin-top: 1.25rem; }
.notice { margin: 0 0 1rem; }
.line { padding: .875rem 0; }
.line + .line { border-top: 2px solid var(--rose-clair); }
.line h2 { font-size: 1.25rem; }
.moment { padding: .75rem 0 .5rem; }
@media (min-width: 48rem) {
  h1 { font-size: 2.25rem; }
  .today { margin-inline: 0; }
  .picture { height: 21rem; --vue: 64%; --haut: -6rem; }
  .words { padding: 1.75rem 2rem 2rem; }
}
@media (min-width: 75rem) {
  .layout { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 0 3rem; align-items: start; }
  .line:first-child { padding-top: 0; }
}
</style>
