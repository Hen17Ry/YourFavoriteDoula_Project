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
    <DoulaAgendaTop
      current="hours"
      :text="t('doula.hours.zone', { city: getZoneCity(calendar.timezone) })"
    />
    <div role="status">
      <p
        v-if="calendar.conflicts"
        class="notice"
      >
        {{ t('doula.hours.conflicts', { n: calendar.conflicts }, calendar.conflicts) }}
        <NuxtLink
          class="lien"
          to="/doula/agenda/appels"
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
.notice { max-width: none; margin: 0 0 1.5rem; }
.front, .side { display: grid; gap: 2.5rem; align-content: start; }
.front > *, .side > * { min-width: 0; }
@media (min-width: 75rem) { .front { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4rem; } }
</style>
