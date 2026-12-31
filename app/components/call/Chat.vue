<script setup lang="ts">
import { CHAT_MAX } from '#shared/utils/rooms'
import type { Call } from '~/composables/useCall'

/** La discussion écrite : d'un navigateur à l'autre, jamais gardée. Un lien reçu reste du texte. */
const { call } = defineProps<{ call: Call }>()
const { t } = useI18n()
const text = ref(''), failed = ref(false)
const list = useTemplateRef('list')
watch(call.chat, async () => {
  call.markRead()
  await nextTick()
  list.value?.scrollTo({ top: list.value.scrollHeight })
}, { immediate: true })
async function send() {
  if (!text.value.trim()) return
  failed.value = !await call.write(text.value)
  if (!failed.value) text.value = ''
}
</script>

<template>
  <section aria-labelledby="chat-title">
    <h2 id="chat-title">
      {{ t('room.chat.title') }}
    </h2>
    <p class="s">
      {{ t('room.chat.text') }}
    </p>
    <div
      ref="list"
      class="log"
      role="log"
      tabindex="0"
      aria-labelledby="chat-title"
    >
      <p v-if="!call.chat.value.length">
        {{ t('room.chat.none') }}
      </p>
      <p
        v-for="line in call.chat.value"
        :key="line.key"
        :class="{ me: line.isMe }"
      >
        <strong>{{ line.isMe ? t('room.chat.me') : line.name }}</strong>
        <span>{{ line.text }}</span>
      </p>
    </div>
    <form
      novalidate
      @submit.prevent="send"
    >
      <div class="field">
        <label for="chat-text">{{ t('room.chat.label') }}</label>
        <textarea
          id="chat-text"
          v-model="text"
          rows="2"
          :maxlength="CHAT_MAX"
          aria-describedby="chat-error"
          @keydown.enter.exact.prevent="send"
        />
        <p
          id="chat-error"
          class="error"
          role="alert"
        >
          {{ failed ? t('room.chat.failed') : '' }}
        </p>
      </div>
      <button class="btn small">
        {{ t('room.chat.send') }}
      </button>
    </form>
  </section>
</template>

<style scoped>
section { display: flex; flex-direction: column; gap: .5rem; min-height: 0; height: 100%; }
.log { flex: 1; min-height: 6rem; padding: .5rem 0; overflow-y: auto; }
.log p { display: grid; padding: .375rem 0; max-width: none; white-space: pre-line; overflow-wrap: anywhere; }
strong { font-size: .875rem; }
.me strong { color: var(--gris); }
textarea { resize: none; }
form { display: grid; justify-items: start; gap: .5rem; }
form .field { width: 100%; }
.field .error:empty { display: none; }
</style>
