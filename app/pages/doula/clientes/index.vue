<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.clients.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/doula/clients')
const list = useKept(data, error)
</script>

<template>
  <SpaceShell home="/doula">
    <h1>{{ t('doula.clients.title') }}</h1>
    <div class="front">
      <AccountPanel :title="t('doula.clients.followed')">
        <p v-if="!list.clients.length">
          {{ t('doula.clients.none') }}
        </p>
        <ul v-else>
          <li
            v-for="client in list.clients"
            :key="client.id"
          >
            <NuxtLink
              class="lien"
              :to="`/doula/clientes/${client.id}`"
            >{{ client.firstName }}</NuxtLink>
            <span>{{ client.cohort ?? client.offer }}</span>
            <strong v-if="client.isPaused">{{ t('doula.clients.paused') }}</strong>
          </li>
        </ul>
      </AccountPanel>
      <AccountPanel :title="t('doula.clients.cohorts')">
        <p v-if="!list.cohorts.length">
          {{ t('doula.clients.noCohort') }}
        </p>
        <ul v-else>
          <li
            v-for="cohort in list.cohorts"
            :key="cohort.id"
          >
            <NuxtLink
              class="lien"
              :to="`/doula/groupes/${cohort.id}`"
            >{{ cohort.name }}</NuxtLink>
            <span>{{ t('doula.clients.enrolled', { n: cohort.enrolled, max: cohort.capacity }) }}</span>
            <span v-if="cohort.next">{{ t('doula.clients.next', { when: formatMoment(Date.parse(cohort.next), list.timezone) }) }}</span>
          </li>
        </ul>
      </AccountPanel>
    </div>
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.front { display: grid; gap: 1.5rem; align-items: start; margin: 1.25rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
section p:last-child, ul { padding: .5rem 0 1rem; }
li { display: grid; padding: .5rem 0 .75rem; }
li + li { border-top: 2px solid var(--rose-clair); }
li .lien { width: fit-content; font-size: 1.1875rem; }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .front { margin-inline: 0; padding: 2rem; gap: 2rem; } }
@media (min-width: 75rem) { .front { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2.5rem; gap: 2.5rem; } }
</style>
