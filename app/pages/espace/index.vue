<script setup lang="ts">
import { formatDate, formatDay, formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('mother.title')} · ${t('home.title')}`, robots: 'noindex' })

const [{ data, error }, { data: rooms, error: failed }] = await Promise.all([useFetch('/api/mother/overview'), useFetch('/api/program')])
const home = useKept(data, error), program = useKept(rooms, failed)
const isOpen = computed(() => !['none', 'suspended', 'ended'].includes(program.value.state))
const next = computed(() => isOpen.value && home.value.current?.next ? formatMoment(Date.parse(home.value.current.next), home.value.timezone) : '')
/** Une phrase et un seul bouton, selon l'endroit où elle en est. */
const now = computed(() => {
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
</script>

<template>
  <SpaceShell
    home="/espace"
    night
  >
    <div class="hello">
      <h1>{{ t('mother.hello', { name: home.firstName }) }}</h1>
      <ProgramLightSwitch />
    </div>
    <div class="layout">
      <div>
        <section
          class="today"
          aria-labelledby="today"
        >
          <ProgramRoom
            class="picture"
            :slug="(now.slug as 'nourrir-bebe')"
            :closed="program.state !== 'active' && program.state !== 'done'"
            eager
          />
          <div class="words">
            <h2 id="today">
              {{ now.title }}
            </h2>
            <p>{{ now.text }}</p>
            <NuxtLink
              v-if="now.to"
              class="btn"
              :to="now.to"
            >{{ now.action }}</NuxtLink>
          </div>
        </section>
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
          v-if="next"
          class="line"
        >
          <h2>{{ t('mother.next') }}</h2>
          <p>{{ next }}</p>
        </section>
      </div>
      <section
        v-if="program.modules.length"
        class="all"
      >
        <h2>{{ t('program.all') }}</h2>
        <p v-if="program.isSolo">
          {{ t('program.solo') }}
        </p>
        <ProgramBuilding
          class="rooms"
          :modules="program.modules"
          :zone="program.zone"
          base="/espace/programme"
        />
      </section>
      <div class="people">
        <section
          v-if="home.current"
          class="line"
        >
          <h2>{{ t('mother.doula') }}</h2>
          <p>{{ t('sale.with', { doula: home.current.doula }) }}</p>
        </section>
        <section class="line">
          <h2>{{ t('program.doubt') }}</h2>
          <a
            class="lien"
            href="/signes-alerte"
          >{{ t('program.alert') }}</a>
        </section>
      </div>
    </div>
  </SpaceShell>
</template>

<style scoped>
.hello { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem; }
h1 { font-size: 1.75rem; }
h2 { font-size: 1.5rem; }
.layout { display: grid; gap: 2rem; margin-top: 1rem; }
/* La fenêtre d'aujourd'hui, éclairée, posée sur son appui */
.today { margin-inline: -1.25rem; background: linear-gradient(var(--aube), var(--craie)); border-bottom: 12px solid var(--rose); }
.picture { --vue: 74%; --haut: -4.5rem; height: 15rem; }
.words { padding: 1.25rem 1.25rem 1.5rem; }
.words h2 { font-size: 1.875rem; }
.words p { margin-top: .5rem; font-size: 1.125rem; }
.words .btn { width: 100%; max-width: 24rem; margin-top: 1.25rem; }
.notice { margin: 1.25rem 0 0; }
.line { margin-top: 1.5rem; }
.line h2 { font-size: 1.25rem; }
.line p::first-letter { text-transform: uppercase; }
.people .line:first-child { margin-top: 0; }
.all > p { margin-top: .375rem; }
.all .rooms { margin: .875rem -1.25rem 0; }
@media (min-width: 48rem) {
  h1 { font-size: 2.25rem; }
  .today, .all .rooms { margin-inline: 0; }
  .picture { height: 21rem; --vue: 64%; --haut: -6rem; }
  .words { padding: 1.75rem 2rem 2rem; }
}
@media (min-width: 75rem) {
  .layout { grid-template: auto 1fr / minmax(0, 1fr) minmax(0, 1.05fr); gap: 0 3rem; }
  .all { grid-area: 1 / 2 / 3; }
  .people { margin-top: 1.5rem; }
  .picture { height: 17rem; --vue: 78%; }
}
</style>
