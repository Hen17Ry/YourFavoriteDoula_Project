<script setup lang="ts">
definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.clients.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/doula/clients')
const list = useKept(data, error)
const TINTS = ['rose', 'beurre', 'sauge', 'lilas', 'brume', 'abricot'] as const
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop
      :title="t('doula.clients.title')"
      :text="list.clients.length ? t('doula.clients.count', { n: list.clients.length }, list.clients.length) : null"
    />
    <UiEmpty
      v-if="!list.clients.length"
      icon="clients"
      :title="t('doula.clients.noneTitle')"
      :text="t('doula.clients.none')"
      to="/doula/agenda/appels"
      :action="t('doula.clients.noneAction')"
    />
    <div
      v-else
      class="rows people"
    >
      <UiRow
        v-for="(client, index) in list.clients"
        :key="client.id"
        :title="client.firstName"
        :text="client.cohort ? `${client.offer}, ${client.cohort}` : client.offer"
        :initial="client.firstName"
        :tint="TINTS[index % 6]"
        :to="`/doula/mamans/${client.id}`"
      >
        <template
          v-if="client.isPaused"
          #tag
        >
          <span class="tag">{{ t('doula.clients.paused') }}</span>
        </template>
      </UiRow>
    </div>
  </SpaceShell>
</template>

<style scoped>
.people { max-width: 52rem; }
.tag { margin-left: .5rem; }
@media (min-width: 75rem) { .people { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 4rem; max-width: none; } .people > .row:nth-child(2) { border-top: 0; } }
</style>
