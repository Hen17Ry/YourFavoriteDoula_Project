<script setup lang="ts">
import { getCalendarLinks } from '#shared/utils/calendar'

/** « Ajouter à mon agenda » : un fichier, Google ou Outlook. Le même titre neutre partout. `room` : l'appel se passe dans le site. */
const { item, side = 'espace', room = true } = defineProps<{ item: { id: string, moves: number, startsAt: string, endsAt: string }, side?: 'espace' | 'doula', room?: boolean, label?: string, plain?: boolean }>()
const { t } = useI18n()
const isOpen = ref(false), id = useId()
const event = computed(() => ({
  id: item.id, moves: item.moves, startsAt: new Date(item.startsAt), endsAt: new Date(item.endsAt), title: t('agenda.event'),
  description: t(room ? 'agenda.eventText' : 'agenda.eventPhone'), url: room ? `${useRequestURL().origin}/${side}/appel/${item.id}` : undefined,
}))
const links = computed(() => getCalendarLinks(event.value))
</script>

<template>
  <div
    class="add"
    :class="{ open: isOpen }"
  >
    <button
      :class="plain ? 'btn line' : 'lien'"
      type="button"
      :aria-label="label"
      :aria-expanded="isOpen"
      :aria-controls="id"
      @click="isOpen = !isOpen"
    >
      {{ t('agenda.calendar') }}
    </button>
    <div
      v-if="isOpen"
      :id="id"
      class="ways"
    >
      <button
        class="lien"
        type="button"
        @click="downloadEvent(event)"
      >
        {{ t('agenda.add.file') }}
      </button>
      <a
        v-for="(href, name) in links"
        :key="name"
        class="lien"
        :href="href"
        target="_blank"
        rel="noopener noreferrer"
      >{{ t(`agenda.add.${name}`) }}<span class="cache"> ({{ t('agenda.add.new') }})</span></a>
      <p>{{ t('agenda.add.note') }}</p>
    </div>
  </div>
</template>

<style scoped>
.add.open { flex-basis: 100%; }
.ways { display: flex; flex-wrap: wrap; gap: .25rem 1.5rem; margin-top: .5rem; padding-left: 1rem; border-left: 3px solid var(--trait); }
.ways p { flex-basis: 100%; font-size: .9375rem; color: var(--gris); }
</style>
