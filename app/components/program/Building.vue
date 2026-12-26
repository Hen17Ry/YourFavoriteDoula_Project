<script setup lang="ts">
import { ROOMS } from '#shared/utils/program'
import type { ModuleSlug, RoomState } from '#shared/utils/program'
import { formatDay } from '#shared/utils/zones'

/** Les six modules : trois étages, deux pièces par étage. Une pièce ouverte est éclairée, les autres ont leurs volets tirés. */
interface Item { slug: ModuleSlug, title: string, room: RoomState, opensAt: string | null, isDone: boolean, isStarted: boolean }
const { modules, base, zone } = defineProps<{ modules: Item[], base: string, zone: string }>()
const { t } = useI18n()
const getNote = ({ room, opensAt, isDone, isStarted }: Item) =>
  room === 'soon'
    ? t('program.opens', { day: formatDay(Date.parse(opensAt!), zone) })
    : room === 'preparing'
      ? t('program.preparing')
      : room === 'closed' ? '' : isDone ? t('program.done') : isStarted ? t('program.started') : ''
const link = resolveComponent('NuxtLink')
</script>

<template>
  <ol class="building">
    <li
      v-for="item in modules"
      :key="item.slug"
      :style="{ '--teinte': `var(--${ROOMS[item.slug].tint})` }"
    >
      <component
        :is="item.room === 'open' ? link : 'div'"
        class="window"
        :to="item.room === 'open' ? `${base}/${item.slug}` : undefined"
      >
        <ProgramRoom
          :slug="item.slug"
          :closed="item.room !== 'open'"
        />
        <span class="label">
          <strong>{{ item.title }}</strong>
          <span
            v-if="getNote(item)"
            class="note"
          ><span
            v-if="item.isDone && item.room === 'open'"
            class="icon icon-done"
            aria-hidden="true"
          />{{ getNote(item) }}</span>
        </span>
      </component>
    </li>
  </ol>
</template>

<style scoped>
.building { container-type: inline-size; display: grid; grid-template-columns: repeat(10, 1fr); margin: 0; padding: 0; list-style: none; border-top: 12px solid var(--rose); }
.facade .building li { max-width: none; grid-column: span 6; }
/* Pièces larges et étroites, en quinconce */
.building li:nth-child(4n + 2), .building li:nth-child(4n + 3) { grid-column: span 4; }
.window { display: grid; grid-template-rows: auto 1fr; height: 100%; color: inherit; }
.room { --vue: 60cqi; --haut: -5cqi; height: 41cqi; }
.label { display: grid; align-content: start; gap: .125rem; min-height: 5.5rem; padding: .75rem .75rem 1rem; background: var(--teinte); border-top: 6px solid var(--rose-clair); }
strong { font-size: 1.0625rem; font-weight: 600; line-height: 1.2; }
.note { display: flex; align-items: flex-start; gap: .25rem; font-size: 1rem; line-height: 1.35; }
.note .icon { width: 1.25rem; height: 1.25rem; margin-top: .0625rem; }
a.window strong { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
a.window { outline-offset: -5px !important; }
a.window:hover .label { background: var(--craie); }
@container (min-width: 32rem) { .label { padding: 1rem 1.25rem 1.25rem; } strong { font-size: 1.25rem; } }
</style>
