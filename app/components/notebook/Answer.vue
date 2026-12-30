<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import type { Draft } from '#shared/utils/notebook'

/** Une réponse, à lire. Toujours du texte, jamais du HTML. */
defineProps<{ answer: Draft }>()
</script>

<template>
  <div class="answer">
    <p
      v-if="answer.state !== 'answered'"
      class="state"
    >
      {{ text.plan[answer.state] }}
    </p>
    <ul v-if="answer.picks.length">
      <li
        v-for="pick in answer.picks"
        :key="pick"
      >
        {{ pick }}
      </li>
    </ul>
    <p
      v-if="answer.text"
      class="own"
    >
      {{ answer.text }}
    </p>
    <ul v-if="answer.people.length">
      <li
        v-for="(person, index) in answer.people"
        :key="index"
      >
        <strong>{{ person.name }}</strong><template v-if="person.phone">
          <a
            class="lien"
            :href="`tel:${person.phone.replace(/[^+\d]/g, '')}`"
          >{{ person.phone }}</a>
        </template><span v-if="person.role">{{ person.role }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.answer { display: grid; gap: .25rem; }
.own { white-space: pre-wrap; }
.state { width: fit-content; padding: 0 .625rem; font-size: .875rem; background: var(--brume); border-radius: 8px; font-weight: 600; }
li:has(strong) { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 .75rem; }
strong { font-weight: 600; }
.lien { min-height: 2.75rem; }
</style>
