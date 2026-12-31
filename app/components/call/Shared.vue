<script setup lang="ts">
/** Ce que la doula lit : les questions que les mères ont choisi de montrer. Elle ne les change pas. */
defineProps<{ questions: { id: string, text: string, firstName: string, isDone: boolean }[], isGroup: boolean }>()
const { t } = useI18n()
</script>

<template>
  <section aria-labelledby="shared-title">
    <h2 id="shared-title">
      {{ t(isGroup ? 'room.questions.titleGroup' : 'room.questions.titleDoula') }}
    </h2>
    <ul v-if="questions.length">
      <li
        v-for="question in questions"
        :key="question.id"
      >
        <strong v-if="isGroup">{{ question.firstName }}</strong>
        <span :class="{ done: question.isDone }">{{ question.text }}</span>
      </li>
    </ul>
    <p v-else>
      {{ t('room.questions.noneDoula') }}
    </p>
  </section>
</template>

<style scoped>
section { display: grid; align-content: start; gap: .625rem; }
li { display: grid; padding: .625rem 0; border-top: 1px solid var(--trait); max-width: none; overflow-wrap: anywhere; }
li:first-child { border-top: 0; }
.done { color: var(--gris); text-decoration: line-through; }
</style>
