<script setup lang="ts">
import { formatTime } from '#shared/utils/zones'

/** Un moment : le jour dans une petite fenêtre, le reste à côté. La fenêtre du prochain est allumée. */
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
.moment { display: grid; grid-template-columns: 5rem minmax(0, 1fr); gap: 1rem; padding: 1rem 0 1.25rem; }
.day { display: grid; align-self: start; place-content: center; min-height: 5rem; padding: .5rem .25rem; text-align: center; line-height: 1.25; background: linear-gradient(var(--aube), var(--craie)); border: 2px solid var(--action); border-bottom: 0; border-radius: 50% 50% 0 0 / .9rem .9rem 0 0; box-shadow: 0 6px 0 var(--rose); }
.day strong { font-size: 1.125rem; font-weight: 600; white-space: nowrap; }
.lit .day { background: var(--action); color: var(--craie); }
.quiet .day { background: none; border-color: var(--rose); box-shadow: none; border-bottom: 2px solid var(--rose); }
.title { font-size: 1.1875rem; font-weight: 600; line-height: 1.25; }
.tag { width: fit-content; margin-top: .25rem; padding: 0 .5rem; font-weight: 600; background: var(--beurre); }
</style>
