<script setup lang="ts">
import type { ModuleSlug, RoomState } from '#shared/utils/program'
import { formatDay } from '#shared/utils/zones'

/** Les six étapes, reliées par un fil. Seules celles qui sont ouvertes s'ouvrent. Jamais de retard ni de pourcentage. */
interface Item { slug: ModuleSlug, title: string, room: RoomState, opensAt: string | null, isDone: boolean, isStarted: boolean, isDraft?: boolean }
const { modules, base, zone, current = null, team = false } = defineProps<{ /** Pour l'équipe : dit ce qui n'est pas encore en ligne. */ team?: boolean, modules: Item[], base: string, zone: string, current?: string | null }>()
const { t } = useI18n()
const link = resolveComponent('NuxtLink')
const getNote = ({ room, opensAt, isDone, isStarted, isDraft }: Item) => team && isDraft
  ? t('program.steps.draft')
  : room === 'soon'
    ? t('program.steps.soon', { day: formatDay(Date.parse(opensAt!), zone) })
    : room === 'open' ? t(`program.steps.${isDone ? 'done' : isStarted ? 'started' : 'open'}`) : t(`program.steps.${room}`)
</script>

<template>
  <ol class="steps">
    <li
      v-for="(item, index) in modules"
      :key="item.slug"
    >
      <component
        :is="item.room === 'open' ? link : 'div'"
        class="step"
        :class="{ done: item.isDone && item.room === 'open', here: item.slug === current, shut: item.room !== 'open' }"
        :to="item.room === 'open' ? `${base}/${item.slug}` : undefined"
        :aria-current="item.slug === current ? 'step' : undefined"
      >
        <span class="n"><span
          v-if="item.isDone && item.room === 'open'"
          class="icon icon-check"
          aria-hidden="true"
        /><template v-else>{{ index + 1 }}</template></span>
        <span class="words"><strong>{{ item.title }}</strong><span class="s">{{ getNote(item) }}</span></span>
        <span
          v-if="item.room === 'open'"
          class="icon icon-next"
          aria-hidden="true"
        />
      </component>
    </li>
  </ol>
</template>

<style scoped>
.steps { margin: 0; padding: 0; list-style: none; }
.facade .steps li { position: relative; max-width: none; }
.steps li + li::before { content: ''; position: absolute; left: 1.3125rem; top: -.75rem; width: 2px; height: 1.5rem; background: var(--rose-clair); }
.step { position: relative; display: flex; align-items: center; gap: .875rem; min-height: 4.125rem; padding: .375rem 0; color: inherit; text-decoration: none; }
.n { display: grid; place-items: center; flex: none; width: 2.75rem; height: 2.75rem; border: 2px solid var(--rose-clair); border-radius: 50%; background: var(--fond); font-weight: 600; font-variant-numeric: tabular-nums; }
.done .n { border-color: transparent; background: var(--rose-clair); }
.here .n { border-color: transparent; background: var(--action); color: var(--craie); }
.words { display: grid; min-width: 0; line-height: 1.35; }
strong { font-weight: 600; overflow-wrap: anywhere; }
.shut strong { font-weight: 500; }
a.step:hover strong { text-decoration: underline; text-underline-offset: 3px; }
.icon-next { flex: none; width: 1.25rem; height: 1.25rem; margin-left: auto; }
.n .icon { width: 1.25rem; height: 1.25rem; }
</style>
