<script setup lang="ts">
import { MESSAGE_MAX } from '#shared/utils/messages'
import type { AuthProblem } from '~/composables/useAuthRequest'

/**
 * Écrire un message. Le rappel « pas un service d'urgence » est toujours au-dessus du champ. Le texte reste dans le champ tant que
 * le serveur n'a pas confirmé, et sur l'appareil si la page se ferme.
 */
const { draftKey, arrived, post, problem, refusals = {} } = defineProps<{ draftKey: string, label: string, arrived: (string | null)[], pending: boolean, problem: AuthProblem | null, minutes: number, post: (sendId: string, text: string) => Promise<boolean>, /** Ce que fait le bouton, quand ce n'est pas un message ordinaire. */ action?: string, refusals?: Partial<Record<AuthProblem, string>> }>()
const { t } = useI18n()
const paused = usePaused()
const refusal = computed(() => problem ? refusals[problem] ?? (problem === 'unavailable' ? t('messages.notSent') : '') : '')
const { text, isKept, restore, clear, start, renew } = useMessageDraft(draftKey)
const field = useTemplateRef('field')
const error = ref(''), sent = ref('')
function grow() {
  const box = field.value
  if (!box) return
  box.style.height = 'auto'
  box.style.height = `${Math.min(box.scrollHeight + 4, window.innerHeight * 0.5)}px`
}
onMounted(async () => {
  // Une saisie faite avant l'arrivée du JavaScript l'emporte
  const typed = field.value?.value ?? ''
  restore(arrived)
  if (typed) text.value = typed
  await nextTick()
  grow()
})
watch(text, async (value) => {
  if (value) error.value = sent.value = ''
  await nextTick()
  grow()
})
async function submit() {
  if (!text.value.trim() || text.value.length > MESSAGE_MAX) {
    error.value = text.value.trim() ? t('messages.tooLong', { max: MESSAGE_MAX }) : t('messages.empty')
    return field.value?.focus()
  }
  if (!await post(start(), text.value)) {
    // Sa doula a changé : c'est un nouvel envoi, pas l'ancien qui se répète
    if (problem === 'changed') renew()
    return
  }
  clear()
  await nextTick()
  sent.value = t('messages.sent')
  field.value?.focus()
}
defineExpose({
  /** Ajoute un texte tout prêt. Rien ne part : la doula relit d'abord. */
  insert(value: string) {
    text.value = [text.value.trimEnd(), value].filter(Boolean).join('\n\n')
    field.value?.focus()
  },
})
</script>

<template>
  <form
    class="composer"
    novalidate
    @submit.prevent="submit"
  >
    <p class="urgent">
      <strong>{{ t('messages.urgent') }}</strong> <a
        class="lien"
        :href="paused ? '/numeros' : '/signes-alerte'"
      >{{ t(paused ? 'space.numbers' : 'messages.urgentLink') }}</a>
    </p>
    <slot />
    <div class="field">
      <label for="message">{{ label }}</label>
      <textarea
        id="message"
        ref="field"
        v-model="text"
        rows="3"
        :aria-invalid="error ? 'true' : undefined"
        aria-describedby="message-error message-help"
      />
      <p
        id="message-error"
        class="problem"
        role="alert"
      >
        {{ error }}
      </p>
    </div>
    <p
      v-if="refusal"
      class="notice"
      role="alert"
    >
      {{ refusal }}
    </p>
    <AccountNotice
      v-else
      :problem="problem"
      :minutes="minutes"
    />
    <div class="end">
      <button
        class="btn"
        :aria-disabled="pending"
        :aria-busy="pending"
      >
        <span
          v-if="!pending"
          class="icon icon-send"
          aria-hidden="true"
        />
        {{ pending ? t('messages.sending') : action ?? t('messages.send') }}
      </button>
      <p
        id="message-help"
        class="help"
      >
        <template v-if="text.length > MESSAGE_MAX * .8">
          {{ t('messages.count', { n: text.length, max: MESSAGE_MAX }) }}
        </template>
        <template v-else-if="isKept">
          {{ t('messages.draft') }}
        </template>
      </p>
      <p
        class="sent"
        role="status"
      >
        {{ sent }}
      </p>
    </div>
  </form>
</template>

<style scoped>
.composer { display: grid; gap: .75rem; padding-top: 1rem; border-top: 1px solid var(--trait); }
.urgent { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .75rem; }
.urgent strong { font-weight: 600; }
textarea { min-height: 5.5rem; resize: none; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
.notice { margin: 0; }
.end { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.25rem; }
.sent { font-weight: 600; }
.help { font-size: .875rem; color: var(--gris); }
.help:empty { display: none; }
</style>
