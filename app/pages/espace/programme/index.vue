<script setup lang="ts">
import { formatDate } from '#shared/utils/zones'

definePageMeta({ access: 'mother' })
const { t, tm, rt } = useI18n()
useSeoMeta({ title: () => `${t('program.title')} · ${t('home.title')}`, robots: 'noindex' })
const { callMinutes } = useSite()
const { data, error } = await useFetch('/api/program')
const program = useKept(data, error)
/** L'étape où elle en est. Tout fini, ou rien d'ouvert : la première qui lui parle. */
const shown = computed(() => {
  const { modules, today, next } = program.value
  return modules.find(({ slug }) => slug === today?.slug) ?? modules.find(({ title }) => title === next?.title) ?? modules.findLast(({ room }) => room === 'open') ?? modules[0]
})
const lead = computed(() => {
  const { state, isSolo, endsAt, zone, modules, today } = program.value
  if (state === 'paused') return t('program.locked.paused')
  if (state === 'suspended' || state === 'ended' || state === 'none') return t(`program.now.${state}`, { day: endsAt ? formatDate(Date.parse(endsAt), zone) : '', n: callMinutes.value })
  const at = modules.findIndex(({ slug }) => slug === today?.slug), rank = (tm('program.ranks') as unknown[])[at]
  return isSolo ? t('program.leadSolo') : rank ? t('program.lead', { rank: rt(rank as string) }) : t('program.leadPlain')
})
const isOpen = computed(() => shown.value?.room === 'open')
</script>

<template>
  <SpaceShell
    home="/espace"
    night
  >
    <UiTop
      :title="t('program.title')"
      :text="lead"
    >
      <template
        v-if="program.state === 'none' || program.state === 'suspended'"
        #action
      >
        <NuxtLink
          class="btn"
          :to="program.state === 'none' ? '/reserver' : '/espace/achats'"
        >{{ t(program.state === 'none' ? 'program.now.call' : 'mother.see') }}</NuxtLink>
      </template>
    </UiTop>
    <div
      v-if="program.modules.length"
      class="split"
    >
      <ProgramSteps
        :modules="program.modules"
        :zone="program.zone"
        :current="shown?.slug"
        base="/espace/programme"
      />
      <article v-if="shown">
        <h2>{{ shown.title }}</h2>
        <p v-if="program.today?.slug === shown.slug && program.today.summary">
          {{ program.today.summary }}
        </p>
        <NuxtLink
          v-if="isOpen"
          class="open"
          :to="`/espace/programme/${shown.slug}`"
          tabindex="-1"
          aria-hidden="true"
        ><ProgramScene :slug="shown.slug"><span class="play"><span class="icon icon-play" /></span></ProgramScene></NuxtLink>
        <ProgramScene
          v-else
          :slug="shown.slug"
          closed
        />
        <NuxtLink
          v-if="isOpen"
          class="btn"
          :to="`/espace/programme/${shown.slug}`"
        >{{ t(shown.isDone ? 'program.again' : shown.isStarted ? 'program.resumeStep' : 'program.startStep') }}</NuxtLink>
      </article>
    </div>
  </SpaceShell>
</template>

<style scoped>
article { display: grid; justify-items: start; align-content: start; gap: 1rem; }
h2 { font-size: 1.625rem; }
.scene, .open { width: 100%; }
.open { border-radius: 24px; }
.play { position: relative; display: grid; place-items: center; width: 4.75rem; height: 4.75rem; border-radius: 50%; background: var(--action); color: var(--craie); }
.play .icon { width: 1.75rem; height: 1.75rem; }
</style>
