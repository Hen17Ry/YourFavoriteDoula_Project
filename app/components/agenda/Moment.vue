<script setup lang="ts">
import { formatTime } from '#shared/utils/zones'

/** Un moment : le jour à gauche, le reste à côté. Le prochain est rose. */
const { startsAt, endsAt, zone } = defineProps<{ startsAt: string, endsAt: string, zone: string, title: string, note?: string, tag?: string, lit?: boolean, quiet?: boolean }>()
const { t, te, localeProperties } = useI18n()
const at = Date.parse(startsAt)
const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(localeProperties.value.language, { timeZone: zone, ...options }).format(at)
const minutes = (Date.parse(endsAt) - at) / 60_000
const length = te(`agenda.length.${minutes}`) ? t(`agenda.length.${minutes}`) : t('agenda.minutes', { n: minutes })
</script>

<template>
  <div
    class="moment"
    :class="{ lit, quiet }"
  >
    <time
      class="day"
      :datetime="startsAt"
    ><span class="cache">{{ part({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }}</span><span aria-hidden="true">{{ part({ weekday: 'short' }).replace('.', '') }}</span><strong aria-hidden="true">{{ part({ day: 'numeric', month: 'short' }) }}</strong></time>
    <div class="words">
      <p class="title">
        {{ title }}
      </p>
      <p>
        {{ t('agenda.at', { time: formatTime(at, zone), length }) }}{{ note ? `, ${note}` : '' }}
      </p>
      <p
        v-if="tag"
        class="tag"
      >
        {{ tag }}
      </p>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.moment { display: grid; grid-template-columns: 4rem minmax(0, 1fr); gap: 1rem; padding: 1rem 0; }
.day { display: grid; align-self: start; place-content: center; min-height: 4rem; padding: .375rem .25rem; text-align: center; line-height: 1.25; background: var(--teinte, var(--brume)); color: var(--encre); border-radius: 15px; }
.day > span:last-of-type { font-size: .8125rem; }
.day strong { font-weight: 600; white-space: nowrap; }
.lit .day { background: var(--rose-peche); }
.quiet .day { background: var(--trait); }
.quiet .title { font-weight: 500; }
.title { font-weight: 600; line-height: 1.35; }
.title + p { color: var(--gris); font-size: .9375rem; }
.tag { margin-top: .375rem; background: var(--beurre); }
.quiet .tag { background: var(--trait); }
.words :slotted(.btn) { display: flex; width: fit-content; margin: .75rem 0 .25rem; }
</style>
