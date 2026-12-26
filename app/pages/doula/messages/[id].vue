<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'

definePageMeta({ access: 'doula', key: route => route.fullPath })
const { t } = useI18n()
type Thread = InternalApi['/api/doula/messages/thread']['get']
const route = useRoute()
const id = String(route.params.id)
/** Les échanges avec les doulas d'avant, seulement si la mère l'accepte. Le serveur le revérifie à chaque lecture. */
const isOld = route.query.avant === '1'
const query = { id, ...isOld ? { old: '1' as const } : {} }
const { data, error } = await useFetch('/api/doula/messages/thread', { query })
const first = useKept(data, error).value
useSeoMeta({ title: () => `${t('doula.messages.title')} · ${t('home.title')}`, robots: 'noindex' })
const { thread, messages, hasMore, trouble, arrived, refresh, showOlder } = useThread<Thread>(first, {
  load: before => $fetch<Thread>('/api/doula/messages/thread', { query: { ...query, ...before ? { before } : {} }, retry: 0, timeout: 15_000 }),
  read: isOld ? undefined : asOf => $fetch('/api/doula/messages/read', { method: 'POST', body: { id, asOf }, retry: 0 }),
  identify: () => id,
})
// Accord retiré, ou cliente confiée à une autre doula : ce qui est à l'écran disparaît aussi
const isGone = computed(() => trouble.value === 'gone')
const { pending, problem, minutes, send } = useAuthRequest()
async function post(sendId: string, text: string) {
  const isSent = await send('/api/doula/messages', { id, sendId, text })
  await refresh()
  if (isSent) toEnd()
  return Boolean(isSent)
}
const other = useAuthRequest()
const status = ref('')
async function settle() {
  if (!await other.send('/api/doula/messages/settle', { id, asOf: thread.value.now })) return
  await refresh()
  status.value = t('doula.messages.settled')
}
const { data: templates } = await useFetch('/api/doula/messages/templates')
const chosen = ref('')
const composer = useTemplateRef('composer'), frame = useTemplateRef('frame')
function insert() {
  const item = templates.value?.templates.find(({ id }) => id === chosen.value)
  if (!item) return
  composer.value?.insert(item.body)
  status.value = t('doula.messages.inserted')
  chosen.value = ''
}
async function toEnd() {
  await nextTick()
  if (frame.value && messages.value.length) window.scrollTo(0, Math.max(0, frame.value.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 96))
}
onMounted(toEnd)
</script>

<template>
  <SpaceShell home="/doula">
    <NuxtLink
      class="lien"
      :to="isOld ? `/doula/messages/${id}` : '/doula/messages'"
    >{{ t(isOld ? 'doula.messages.oldBack' : 'doula.messages.back') }}</NuxtLink>
    <h1>{{ isOld ? t('doula.messages.oldTitle') : t('doula.messages.with', { name: thread.firstName }) }}</h1>
    <p
      v-if="isGone"
      class="notice"
      role="alert"
    >
      {{ t(isOld ? 'doula.messages.oldClosed' : 'doula.messages.closed') }}
    </p>
    <template v-else>
      <p>{{ t(isOld ? 'doula.messages.oldText' : 'doula.messages.private') }}</p>
      <DoulaPause
        v-if="thread.pause && !isOld"
        :pause="thread.pause"
      />
      <p
        v-if="!isOld"
        class="links"
      >
        <NuxtLink
          class="lien"
          :to="`/doula/clientes/${id}`"
        >{{ t('doula.messages.client') }}</NuxtLink>
        <NuxtLink
          v-if="thread.hasOld"
          class="lien"
          :to="`/doula/messages/${id}?avant=1`"
        >{{ t('doula.messages.old') }}</NuxtLink>
      </p>
      <div class="talk">
        <button
          v-if="hasMore"
          class="lien"
          type="button"
          @click="showOlder"
        >
          {{ t('messages.older') }}
        </button>
        <p
          v-if="!messages.length"
          class="empty"
        >
          {{ t(isOld || thread.pause ? 'messages.noneOld' : 'doula.messages.empty') }}
        </p>
        <MessageList
          :messages="messages"
          :zone="thread.timezone"
          side="doula"
          :name="thread.firstName"
          :now="0"
        />
        <div role="status">
          <p
            v-if="arrived"
            :key="arrived"
            class="cache"
          >
            {{ t('messages.new') }}
          </p>
          <p
            v-if="trouble === 'offline'"
            class="notice"
          >
            {{ t('messages.offline') }}
          </p>
        </div>
        <AccountNotice
          v-if="trouble === 'login' && problem !== 'login'"
          problem="login"
          :minutes="1"
        />
        <div
          v-if="!isOld"
          ref="frame"
        >
          <MessageComposer
            ref="composer"
            :draft-key="`${thread.owner}:${id}`"
            :label="t('doula.messages.label')"
            :arrived="messages.map(({ sendId }) => sendId)"
            :pending="pending"
            :problem="problem"
            :minutes="minutes"
            :post="post"
            :refusals="{ expired: t('doula.messages.closed') }"
          >
            <p
              v-if="thread.waitingSince"
              class="delay"
            >
              {{ t('doula.messages.reply', { n: thread.replyHours }) }}
              <button
                class="lien"
                type="button"
                :aria-disabled="other.pending.value"
                @click="settle"
              >
                {{ t('doula.messages.settle') }}
              </button>
            </p>
            <div
              v-if="templates?.templates.length"
              class="field"
            >
              <label for="template">{{ t('doula.messages.template') }}</label>
              <select
                id="template"
                v-model="chosen"
              >
                <option value="">
                  {{ t('doula.messages.pick') }}
                </option>
                <option
                  v-for="item in templates.templates"
                  :key="item.id"
                  :value="item.id"
                >
                  {{ item.title }}
                </option>
              </select>
              <button
                v-if="chosen"
                class="lien"
                type="button"
                @click="insert"
              >
                {{ t('doula.messages.insert') }}
              </button>
            </div>
            <p
              class="done"
              role="status"
            >
              {{ status }}
            </p>
          </MessageComposer>
        </div>
      </div>
      <div
        v-if="!isOld"
        class="help"
      >
        <MessageHelp
          :asked="thread.help?.createdAt ?? null"
          :zone="thread.timezone"
          @done="refresh()"
        />
      </div>
    </template>
  </SpaceShell>
</template>

<style scoped>
h1 { margin-top: .25rem; font-size: 1.75rem; }
h1 + p { margin-top: .5rem; }
.links { display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
.talk { display: grid; gap: 1rem; max-width: 52rem; margin-top: 1rem; }
.talk > .lien { justify-self: center; }
.empty { padding: 1.5rem 1.25rem; background: var(--aube); border-left: 6px solid var(--rose); }
.composer { margin: .5rem -1.25rem 0; }
.delay { display: flex; flex-wrap: wrap; align-items: center; gap: 0 1.25rem; font-weight: 500; }
.field { max-width: 26rem; }
.done { font-weight: 600; }
.done:empty { margin-top: -.875rem; }
.notice { margin: 0; }
.help { max-width: 52rem; margin-top: 2rem; }
@media (min-width: 48rem) { h1 { font-size: 2.25rem; } .composer { margin-inline: 0; padding: 1.25rem 1.5rem 1.5rem; } }
</style>
