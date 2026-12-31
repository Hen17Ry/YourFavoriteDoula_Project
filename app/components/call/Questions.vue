<script setup lang="ts">
import { CALL_QUESTION_MAX } from '#shared/utils/rooms'

/** Ses questions pour cet appel. Pour elle seule, sauf celles qu'elle montre. Cochées au fil de l'appel. */
interface Question { id: string, text: string, isShared: boolean, isDone: boolean }
const { id, questions, accepted, isLive = false, isOver = false } = defineProps<{ id: string, questions: Question[], accepted: boolean, isLive?: boolean, isOver?: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const { pending, problem, minutes, send } = useAuthRequest()
const isAdding = ref(false), text = ref(''), isShared = ref(false), error = ref(''), status = ref('')
const field = useTemplateRef('field'), opener = useTemplateRef('opener')
const URL = '/api/mother/room/questions'
const about = (action: string, question: Question) => t('room.questions.about', { action: t(`room.questions.${action}`), text: question.text })
/** Un accord donné sur un ancien texte ne suffit pas : on le redemande avant la première question. */
const mustAccept = ref(false)

async function open() {
  isAdding.value = true
  status.value = ''
  problem.value = null
  mustAccept.value = !accepted
  await nextTick()
  field.value?.focus()
}
async function close() {
  isAdding.value = false
  text.value = error.value = ''
  isShared.value = false
  await nextTick()
  opener.value?.focus()
}
async function add() {
  error.value = text.value.trim() ? '' : t('room.questions.empty')
  if (error.value) return field.value?.focus()
  if (!await send(URL, { id, text: text.value.trim(), isShared: isShared.value })) return
  emit('changed')
  await close()
  status.value = t('room.questions.saved')
}
async function change(question: Question, next: { isShared?: boolean, isDone?: boolean }) {
  if (await send(URL, { id: question.id, ...next }, 'PUT')) emit('changed')
}
async function remove(question: Question) {
  if (await send(`${URL}/remove`, { id: question.id })) emit('changed')
}
</script>

<template>
  <section
    class="questions"
    aria-labelledby="questions-title"
  >
    <h2 id="questions-title">
      {{ t('room.questions.title') }}
    </h2>
    <p class="s">
      {{ t(isLive ? 'room.questions.text' : 'room.questions.prepare') }}
    </p>
    <p
      class="cache"
      role="status"
    >
      {{ status }}
    </p>
    <ul v-if="questions.length">
      <li
        v-for="question in questions"
        :key="question.id"
      >
        <label class="check">
          <input
            type="checkbox"
            :checked="question.isDone"
            @change="change(question, { isDone: !question.isDone })"
          >
          <span :class="{ done: question.isDone }">{{ question.text }}</span>
        </label>
        <p class="s">
          {{ t(question.isShared ? 'room.questions.shared' : 'room.questions.private') }}
        </p>
        <div class="actions">
          <button
            class="lien"
            type="button"
            :aria-label="about(question.isShared ? 'hide' : 'shareNow', question)"
            @click="change(question, { isShared: !question.isShared })"
          >
            {{ t(question.isShared ? 'room.questions.hide' : 'room.questions.shareNow') }}
          </button>
          <button
            class="lien"
            type="button"
            :aria-label="about('remove', question)"
            @click="remove(question)"
          >
            {{ t('room.questions.remove') }}
          </button>
        </div>
      </li>
    </ul>
    <p v-else-if="!isAdding">
      {{ t('room.questions.none') }}
    </p>
    <NotebookConsent
      v-if="isAdding && mustAccept"
      @accepted="mustAccept = false; emit('changed')"
    />
    <form
      v-else-if="isAdding"
      novalidate
      @submit.prevent="add"
    >
      <div class="field">
        <label :for="`q-${id}`">{{ t('room.questions.label') }}</label>
        <textarea
          :id="`q-${id}`"
          ref="field"
          v-model="text"
          rows="3"
          :maxlength="CALL_QUESTION_MAX"
          :aria-invalid="error ? 'true' : undefined"
          :aria-describedby="`q-${id}-error`"
          @input="error = ''"
        />
        <p
          :id="`q-${id}-error`"
          class="error"
          role="alert"
        >
          {{ error }}
        </p>
      </div>
      <label class="check">
        <input
          v-model="isShared"
          type="checkbox"
        >
        <span>{{ t('room.questions.share') }}</span>
      </label>
      <p
        v-if="problem === 'full' || problem === 'closed'"
        class="notice"
        role="alert"
      >
        {{ t(`room.questions.${problem}`) }}
      </p>
      <AccountActions
        :label="t('room.questions.save')"
        :pending="pending"
        @cancel="close"
      />
    </form>
    <AccountNotice
      v-if="problem !== 'full' && problem !== 'closed'"
      :problem="problem"
      :minutes="minutes"
    />
    <button
      v-if="!isAdding && !isOver"
      ref="opener"
      class="btn line small"
      type="button"
      @click="open"
    >
      <span
        class="icon icon-add"
        aria-hidden="true"
      />{{ t('room.questions.add') }}
    </button>
  </section>
</template>

<style scoped>
.questions { display: grid; align-content: start; justify-items: start; gap: .625rem; }
.questions > * { min-width: 0; }
ul, form { width: 100%; }
li { display: grid; padding: .5rem 0; border-top: 1px solid var(--trait); max-width: none; }
li:first-child { border-top: 0; }
li > .s, li > .actions { margin-left: 2.125rem; }
.check span { overflow-wrap: anywhere; }
.done { color: var(--gris); text-decoration: line-through; }
form { display: grid; gap: .5rem; }
.icon { width: 1.25rem; height: 1.25rem; }
</style>
