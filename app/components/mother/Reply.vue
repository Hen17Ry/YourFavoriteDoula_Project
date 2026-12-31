<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import { MESSAGE_MAX } from '#shared/utils/messages'
import { formatMoment } from '#shared/utils/zones'

/** Le dernier mot de sa doula, et de quoi répondre sans changer d'écran. « Lu » se note dans la conversation, pas ici. */
const { doula } = defineProps<{ doula: string, unread: number }>()
const { t } = useI18n()
type Thread = InternalApi['/api/mother/messages']['get']
const { data, refresh } = await useFetch<Thread>('/api/mother/messages', { key: 'accueil-messages', lazy: true, retry: 0 })
const last = computed(() => data.value?.messages.filter(({ mine }) => !mine).at(-1) ?? null)
const draft = shallowRef<ReturnType<typeof useMessageDraft> | null>(null)
const text = computed({ get: () => draft.value?.text.value ?? '', set: value => draft.value && (draft.value.text.value = value) })
watch(data, (thread) => {
  if (!thread || draft.value || !import.meta.client) return
  draft.value = useMessageDraft(thread.owner)
  draft.value.restore(thread.messages.map(({ sendId }) => sendId))
})
const { pending, problem, minutes, send } = useAuthRequest()
const { say } = useToast()
const field = useTemplateRef('field')
const error = ref('')
async function submit() {
  const thread = data.value, value = text.value
  if (!thread?.doula || !draft.value) return
  error.value = !value.trim() ? t('messages.empty') : value.length > MESSAGE_MAX ? t('messages.tooLong', { max: MESSAGE_MAX }) : ''
  if (error.value) return field.value?.focus()
  if (!await send('/api/mother/messages', { doulaId: thread.doula.id, sendId: draft.value.start(), text: value })) {
    if (problem.value === 'changed') {
      draft.value.renew()
      await refresh()
    }
    return
  }
  draft.value.clear()
  say(t('mother.sent'))
  await refresh()
}
</script>

<template>
  <section aria-labelledby="doula">
    <h2 id="doula">
      {{ t('mother.yourDoula', { doula }) }}
    </h2>
    <UiSkeleton
      v-if="!data"
      :lines="2"
    />
    <template v-else>
      <div
        v-if="last"
        class="bubble"
      >
        <p class="text">
          {{ last.text }}
        </p>
        <p class="s">
          <time :datetime="last.at">{{ formatMoment(Date.parse(last.at), data.timezone) }}</time>
        </p>
      </div>
      <p v-else>
        {{ t('mother.noMessage', { doula }) }}
      </p>
      <form
        v-if="data.writing === 'open'"
        novalidate
        @submit.prevent="submit"
      >
        <p class="s">
          {{ t('messages.urgent') }} <a
            class="lien"
            href="/signes-alerte"
          >{{ t('messages.urgentLink') }}</a>
        </p>
        <div class="line">
          <div class="field">
            <label
              class="cache"
              for="reponse"
            >{{ t('mother.replyLabel', { doula }) }}</label>
            <textarea
              id="reponse"
              ref="field"
              v-model="text"
              rows="1"
              :placeholder="t('mother.replyTo', { doula })"
              :aria-invalid="error ? 'true' : undefined"
              aria-describedby="reponse-erreur"
              @input="error = ''"
            />
          </div>
          <button
            class="btn"
            :aria-label="t('messages.send')"
            :aria-disabled="pending"
            :aria-busy="pending"
          >
            <span
              v-if="!pending"
              class="icon icon-send"
              aria-hidden="true"
            />
          </button>
        </div>
        <p
          id="reponse-erreur"
          class="error"
          role="alert"
        >
          {{ error || (problem === 'changed' ? t('messages.changed') : problem === 'unavailable' ? t('messages.notSent') : '') }}
        </p>
        <AccountNotice
          v-if="problem !== 'changed' && problem !== 'unavailable'"
          :problem="problem"
          :minutes="minutes"
        />
      </form>
      <p v-else>
        {{ t(`messages.${data.writing}`) }}
      </p>
    </template>
    <NuxtLink
      class="lien all"
      to="/espace/messages"
    >{{ unread ? t('mother.unread', { n: unread }, unread) : t('mother.allMessages') }}</NuxtLink>
  </section>
</template>

<style scoped>
section { display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; align-content: start; }
.text { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 5; white-space: pre-line; overflow-wrap: anywhere; }
.bubble .s { margin-top: .375rem; }
form { display: grid; grid-template-columns: minmax(0, 1fr); gap: .25rem; }
form > .s { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .5rem; }
.line { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem; align-items: end; }
textarea { display: block; field-sizing: content; max-height: 12rem; padding-block: .6875rem; resize: none; }
.line .btn { min-width: 3.5rem; padding-inline: 1rem; }
.error { color: var(--alerte); font-weight: 500; } .error:empty { display: none; }
.all { justify-self: start; }
</style>
