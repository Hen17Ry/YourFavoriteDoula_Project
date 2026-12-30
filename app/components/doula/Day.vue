<script setup lang="ts">
import { formatMinute, getLocalMinute } from '#shared/utils/zones'

/** Sa journée sur une colonne d'heures. Chaque bloc commence et finit à sa vraie place ; la ligne rouge est maintenant. */
interface Moment { id: string, kind: 'call' | 'appointment' | 'session', startsAt: string, endsAt: string, name: string, people: number | null, to: string }
const { events, zone, now } = defineProps<{ events: Moment[], zone: string, now: string }>()
const { t } = useI18n()
const HOUR = 3.625
const minute = (date: string) => getLocalMinute(Date.parse(date), zone)
const clock = ref(now)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => timer = setInterval(() => clock.value = new Date().toISOString(), 60_000))
onBeforeUnmount(() => clearInterval(timer))
const blocks = computed(() => events.map((event) => {
  const from = minute(event.startsAt), length = (Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000
  // Passé minuit, le bloc s'arrête en bas de la journée
  return { ...event, from, to: Math.min(1440, from + length), length, link: event.to }
}))
const first = computed(() => Math.max(0, Math.min(...blocks.value.map(({ from }) => Math.floor(from / 60)), 23) - 1))
const last = computed(() => Math.min(24, Math.max(...blocks.value.map(({ to }) => Math.ceil(to / 60)), first.value + 5) + 0))
const place = (at: number) => `${((at - first.value * 60) / 60 * HOUR).toFixed(3)}rem`
const nowAt = computed(() => minute(clock.value))
const isNowShown = computed(() => nowAt.value >= first.value * 60 && nowAt.value <= last.value * 60)
const TINTS = { call: 'brume', appointment: 'rose', session: 'lilas' } as const
</script>

<template>
  <div
    class="day"
    :style="{ height: `${(last - first) * HOUR}rem` }"
  >
    <span
      v-for="hour in last - first"
      :key="hour"
      class="hour"
      :style="{ top: `${(hour - 1) * HOUR}rem` }"
      aria-hidden="true"
    >{{ formatMinute((first + hour - 1) * 60) }}</span>
    <ul>
      <li
        v-for="event in blocks"
        :key="event.id"
        :style="{ top: place(event.from), height: `calc(${((event.to - event.from) / 60 * HOUR).toFixed(3)}rem - 3px)` }"
      >
        <NuxtLink
          :to="event.link"
          :class="[`teinte-${TINTS[event.kind]}`, { short: event.length < 60 }]"
        ><strong>{{ formatMinute(event.from) }}, {{ event.name }}</strong><span class="s">{{ t(`doula.kinds.${event.kind}`) }}<template v-if="event.people !== null">, {{ t('doula.people', { n: event.people }, event.people) }}</template></span></NuxtLink>
      </li>
    </ul>
    <span
      v-if="isNowShown"
      class="now"
      :style="{ top: place(nowAt) }"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.day { position: relative; margin-top: 1rem; }
.hour { position: absolute; right: 0; left: 0; padding-top: .25rem; font-size: .875rem; line-height: 1.25; color: var(--gris); border-top: 1px solid var(--trait); }
ul { position: absolute; inset: 0 0 0 3.75rem; margin: 0; padding: 0; list-style: none; }
.facade .day li { position: absolute; right: 0; left: 0; max-width: none; min-height: 2.75rem; }
a { display: flex; flex-direction: column; height: 100%; min-height: 2.75rem; padding: .5rem .875rem; overflow: hidden; color: inherit; line-height: 1.35; text-decoration: none; border-radius: 13px; outline-offset: 2px; }
a:hover { box-shadow: inset 0 0 0 2px var(--encre); }
a strong { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.short { flex-direction: row; align-items: center; justify-content: space-between; gap: .75rem; padding-block: 0; }
.short .s { white-space: nowrap; }
a .s { color: var(--encre); }
.now { position: absolute; right: 0; left: 2.75rem; height: 2px; background: var(--alerte); pointer-events: none; }
.now::before { position: absolute; top: -4px; left: 0; width: .625rem; height: .625rem; content: ''; background: var(--alerte); border-radius: 50%; }
@media (max-width: 30rem) { .short .s { display: none; } }
</style>
