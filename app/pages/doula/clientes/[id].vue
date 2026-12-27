<script setup lang="ts">
import { formatDay, formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
const id = useRoute().params.id as string
const { data, error } = await useFetch('/api/doula/clients/detail', { query: { id } })
const client = useKept(data, error)
useSeoMeta({ title: () => `${client.value.firstName} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <SpaceHome
    home="/doula"
    :title="client.firstName"
  >
    <DoulaPause
      v-if="client.pause"
      :pause="client.pause"
    />
    <dl>
      <div>
        <dt>{{ t('doula.clients.offer') }}</dt>
        <dd>{{ client.offer }}</dd>
      </div>
      <div v-if="client.cohort">
        <dt>{{ t('doula.clients.cohort') }}</dt>
        <dd>
          <NuxtLink
            class="lien"
            :to="`/doula/groupes/${client.cohort.id}`"
          >{{ client.cohort.name }}</NuxtLink>
        </dd>
      </div>
      <div>
        <dt>{{ t('doula.clients.zone') }}</dt>
        <dd>{{ getZoneCity(client.timezone) }}</dd>
      </div>
      <div>
        <dt>{{ t('doula.clients.until') }}</dt>
        <dd>{{ formatDay(Date.parse(client.endsAt), client.zone) }}</dd>
      </div>
      <div>
        <dt>{{ t('doula.clients.appointments') }}</dt>
        <dd>{{ t('doula.clients.remaining', { n: client.remaining }, client.remaining) }}</dd>
        <dd
          v-for="item in client.appointments"
          :key="item.id"
        >
          {{ formatMoment(Date.parse(item.startsAt), client.zone) }}
        </dd>
      </div>
    </dl>
    <NuxtLink
      class="btn"
      :to="`/doula/messages/${id}`"
    >{{ t('doula.agenda.write') }}</NuxtLink>
    <NuxtLink
      v-if="client.shared"
      class="lien"
      :to="`/doula/carnet/${id}`"
    >{{ t('doula.clients.shared') }}</NuxtLink>
    <NuxtLink
      class="lien"
      to="/doula/clientes"
    >{{ t('doula.clients.back') }}</NuxtLink>
  </SpaceHome>
</template>

<style scoped>
dl { margin: 1.5rem 0 1rem; }
:is(.btn, .lien) + .lien { display: flex; width: fit-content; margin-top: 1rem; }
dl > div { padding: .75rem 0; border-top: 2px solid var(--rose-clair); }
dt { font-weight: 600; }
dd { margin: 0; }
@media (min-width: 48rem) { dl > div { display: grid; grid-template-columns: 16rem 1fr; } dd { grid-column: 2; } }
</style>
