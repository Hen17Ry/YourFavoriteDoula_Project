<script setup lang="ts">
import { formatDay, formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
const id = useRoute().params.id as string
const { data, error } = await useFetch('/api/doula/cohorts/detail', { query: { id } })
const cohort = useKept(data, error)
useSeoMeta({ title: () => `${cohort.value.name} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <SpaceHome
    home="/doula"
    :title="cohort.name"
    :text="t('doula.clients.enrolled', { n: cohort.clients.length, max: cohort.capacity })"
  >
    <h2>{{ t('doula.clients.sessions') }}</h2>
    <ol>
      <li
        v-for="session in cohort.sessions"
        :key="session.id"
      >
        <strong>{{ session.title }}</strong>
        <span>{{ formatMoment(Date.parse(session.startsAt), cohort.zone) }}</span>
        <a
          v-if="session.meetingUrl"
          class="lien"
          :href="session.meetingUrl"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="`${t('doula.calls.join')} : ${session.title}`"
        >{{ t('doula.calls.join') }}</a>
      </li>
    </ol>
    <h2>{{ t('program.title') }}</h2>
    <ul class="modules">
      <li
        v-for="item in cohort.modules"
        :key="item.slug"
      >
        <NuxtLink
          class="lien"
          :to="`/doula/programme/${item.slug}`"
        >{{ item.title }}</NuxtLink>
        <span>{{ t(item.isOpen ? 'program.openForGroup' : 'program.opens', { day: formatDay(Date.parse(item.opensAt), cohort.zone) }) }}</span>
      </li>
    </ul>
    <p>{{ t('program.private') }}</p>
    <h2>{{ t('doula.clients.followed') }}</h2>
    <p v-if="!cohort.clients.length">
      {{ t('doula.clients.nobody') }}
    </p>
    <ul v-else>
      <li
        v-for="client in cohort.clients"
        :key="client.id"
      >
        <NuxtLink
          class="lien"
          :to="`/doula/clientes/${client.id}`"
        >{{ client.firstName }}</NuxtLink>
      </li>
    </ul>
    <NuxtLink
      class="lien"
      to="/doula/clientes"
    >{{ t('doula.clients.back') }}</NuxtLink>
  </SpaceHome>
</template>

<style scoped>
h2 { margin: 2rem 0 .75rem; font-size: 1.5rem; }
ol { margin: 0; padding: 0; list-style: none; }
ol li { display: grid; padding: .625rem 0; border-top: 2px solid var(--rose-clair); }
ol .lien { width: fit-content; }
ul { margin-bottom: 1rem; }
.modules li { display: grid; padding: .5rem 0; border-top: 2px solid var(--rose-clair); }
.modules .lien { width: fit-content; }
@media (min-width: 48rem) { ol li { grid-template-columns: 9rem 1fr auto; align-items: center; } }
</style>
