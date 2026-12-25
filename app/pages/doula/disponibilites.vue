<script setup lang="ts">
import { getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.hours.title')} · ${t('home.title')}`, robots: 'noindex' })

const { data, error, refresh } = await useFetch('/api/doula/calendar')
if (error.value) throw createError({ status: error.value.statusCode ?? 503, fatal: true })
const calendar = shallowRef(data.value!)
watch(data, (value) => {
  if (value) calendar.value = value
})
provide(openRowKey, ref(null))
// Changer le lien visio demande une vérification récente
const check = useTemplateRef('check')
provide(recentCheckKey, () => check.value!.ask())
provide(calendarKey, { calendar, refresh: () => refresh() })
</script>

<template>
  <SpaceShell home="/doula">
    <h1>{{ t('doula.hours.title') }}</h1>
    <p class="zone">
      {{ t('doula.hours.zone', { city: getZoneCity(calendar.timezone) }) }}
    </p>
    <div role="status">
      <p
        v-if="calendar.conflicts"
        class="notice"
      >
        {{ t('doula.hours.conflicts', { n: calendar.conflicts }, calendar.conflicts) }}
        <NuxtLink
          class="lien"
          to="/doula/appels"
        >{{ t('doula.hours.seeConflicts') }}</NuxtLink>
      </p>
    </div>
    <div class="front">
      <CalendarWeek />
      <div class="side">
        <CalendarExceptions />
        <CalendarSettings />
      </div>
    </div>
    <AccountIdentity ref="check" />
  </SpaceShell>
</template>

<style scoped>
h1 { font-size: 2rem; }
.zone { margin-top: .5rem; }
.notice { max-width: none; margin: 1rem 0 0; }
.front, .side { display: grid; gap: 1.5rem; align-content: start; }
.front { align-items: start; margin: 1.25rem -1.25rem 0; padding: 1.5rem 1.25rem 2rem; background: var(--rose-peche); }
@media (min-width: 48rem) { h1 { font-size: 2.75rem; } .front { margin-inline: 0; padding: 2rem; } .front, .side { gap: 2rem; } }
@media (min-width: 75rem) { .front { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 2.5rem; } .front, .side { gap: 2.5rem; } }
</style>
