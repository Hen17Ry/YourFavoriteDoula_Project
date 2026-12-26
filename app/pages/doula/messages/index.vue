<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.messages.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error, refresh } = await useFetch('/api/doula/messages')
const list = useKept(data, error)
provide(openRowKey, ref(null))
const when = (date: string) => formatMoment(Date.parse(date), list.value.timezone)
// La liste se relit quand la page redevient visible, et toutes les minutes
let timer: ReturnType<typeof setInterval> | undefined
const follow = () => document.visibilityState === 'visible' && refresh()
onMounted(() => {
  timer = setInterval(follow, 60_000)
  document.addEventListener('visibilitychange', follow)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', follow)
})
</script>

<template>
  <SpaceShell home="/doula">
    <h1>{{ t('doula.messages.title') }}</h1>
    <p class="lead">
      {{ list.threads.length ? t('doula.messages.lead') : t('doula.messages.none') }}
    </p>
    <ul
      v-if="list.threads.length"
      class="threads"
    >
      <li
        v-for="thread in list.threads"
        :key="thread.id"
      >
        <NuxtLink
          :to="`/doula/messages/${thread.id}`"
          :class="{ waits: thread.waiting }"
        >
          <span><strong>{{ thread.firstName }}</strong><span v-if="thread.cohort">, {{ thread.cohort }}</span></span>
          <span v-if="thread.waiting">{{ t('doula.since', { when: when(thread.waitingSince!) }) }}</span>
          <span v-else>{{ thread.lastAt ? t('doula.messages.last', { when: when(thread.lastAt) }) : t('doula.messages.quiet') }}</span>
          <span
            v-if="thread.waiting"
            class="tag"
            :class="{ late: thread.isLate }"
          >{{ t('doula.messages.waits', { n: thread.waiting }, thread.waiting) }}<template v-if="thread.isLate">, {{ t('doula.late').toLowerCase() }}</template></span>
        </NuxtLink>
      </li>
    </ul>
    <div class="front">
      <MessageTemplates />
      <MessageHelp
        :asked="list.help?.createdAt ?? null"
        :zone="list.timezone"
        @done="refresh()"
      />
    </div>
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.lead { margin-top: .5rem; }
.threads { max-width: 60rem; margin-top: 1.25rem; }
.threads li + li { border-top: 2px solid var(--rose-clair); }
.threads a { display: grid; gap: .125rem; padding: 1rem; color: inherit; border-left: 6px solid transparent; }
.threads a.waits { background: var(--aube); border-left-color: var(--rose); }
.threads a:hover { background: var(--rose-peche); }
.threads strong { font-size: 1.1875rem; font-weight: 600; text-decoration: underline; text-underline-offset: 5px; }
.tag { width: fit-content; padding: 0 .5rem; font-weight: 600; background: var(--rose-peche); }
.tag.late { background: var(--beurre); }
.front { display: grid; gap: 1.5rem; align-items: start; margin: 2rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .threads a { grid-template-columns: 1fr auto; align-items: center; column-gap: 1.5rem; } .threads .tag { grid-column: 1; } .front { margin-inline: 0; padding: 2rem; gap: 2rem; } }
@media (min-width: 75rem) { .front { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2.5rem; gap: 2.5rem; } }
</style>
