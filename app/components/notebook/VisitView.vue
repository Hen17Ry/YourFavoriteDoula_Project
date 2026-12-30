<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import type { VisitBody } from '#shared/utils/notebook'
import { formatMoment } from '#shared/utils/zones'

/** Un rendez-vous médical, à lire : pour la doula, ou pour comparer deux versions. */
defineProps<{ visit: VisitBody & { startsAt: string | null, timezone: string } }>()
</script>

<template>
  <div class="view">
    <p><strong>{{ visit.kind || text.visit.untitled }}</strong></p>
    <p v-if="visit.startsAt">
      {{ formatMoment(Date.parse(visit.startsAt), visit.timezone) }}
    </p>
    <p v-if="visit.place">
      {{ visit.place }}
    </p>
    <ul v-if="visit.questions.length">
      <li
        v-for="question in visit.questions"
        :key="question.id"
      >
        <p>{{ question.text }}<em v-if="question.state !== 'todo'">{{ question.state === 'asked' ? text.visit.asked : text.visit.carried }}</em></p>
        <p
          v-if="question.answer"
          class="own"
        >
          {{ question.answer }}
        </p>
      </li>
    </ul>
    <p
      v-if="visit.notes"
      class="own"
    >
      {{ visit.notes }}
    </p>
    <ul v-if="visit.tasks.length">
      <li
        v-for="task in visit.tasks"
        :key="task.id"
      >
        {{ task.text }}<em v-if="task.done">{{ text.visit.taskDone }}</em>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.view { display: grid; gap: .5rem; }
.view p:first-letter { text-transform: uppercase; }
.own { white-space: pre-wrap; }
strong { font-weight: 600; }
li { padding: .375rem 0; }
li + li { border-top: 1px solid var(--trait); }
em { margin-left: .75rem; padding: 0 .5rem; font-style: normal; font-size: .875rem; background: var(--brume); border-radius: 8px; }
</style>
