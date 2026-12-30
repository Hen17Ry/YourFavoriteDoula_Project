<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import { formatDay } from '#shared/utils/zones'

definePageMeta({ access: 'mother', key: route => route.fullPath })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('messages.title')} · ${t('home.title')}`, robots: 'noindex' })
type Thread = InternalApi['/api/mother/messages']['get']
/** Un ancien échange, en lecture seule : son adresse porte l'identifiant de cette doula. */
const old = useRoute().query.avec
const query = typeof old === 'string' ? { doula: old } : {}
const { data, error } = await useFetch('/api/mother/messages', { query })
const first = useKept(data, error).value
const { pending, problem, minutes, send } = useAuthRequest()
/** La doula affichée au moment d'écrire : un message ne part jamais vers une autre. */
const shown = ref(first.doula?.id ?? '')
const { thread, messages, hasMore, trouble, arrived, refresh, showOlder } = useThread<Thread>(first, {
  load: before => $fetch<Thread>('/api/mother/messages', { query: { ...query, ...before ? { before } : {} }, retry: 0, timeout: 15_000 }),
  read: 'doula' in query ? undefined : asOf => $fetch('/api/mother/messages/read', { method: 'POST', body: { doulaId: shown.value, asOf }, retry: 0 }),
  identify: page => page.doula?.id,
})
const paused = usePaused()
const name = computed(() => thread.value.doula?.firstName ?? '')
const clock = ref(Date.parse(first.now))
watch(thread, page => clock.value = Date.parse(page.now))
async function post(sendId: string, text: string) {
  const isSent = await send('/api/mother/messages', { doulaId: shown.value, sendId, text })
  await refresh()
  if (isSent || problem.value === 'changed') shown.value = thread.value.doula?.id ?? ''
  if (isSent) toEnd()
  return Boolean(isSent)
}
const fix = useAuthRequest()
async function edit(id: string, text: string) {
  const isSaved = await fix.send('/api/mother/messages', { id, text }, 'PUT')
  if (isSaved) await refresh()
  if (isSaved) return null
  if (fix.problem.value === 'too-many') return t('account.problem.tooMany', { n: fix.minutes.value }, fix.minutes.value)
  return t(fix.problem.value === 'late' ? 'messages.editLate' : fix.problem.value === 'login' ? 'account.problem.login' : 'messages.notSent')
}
const share = useAuthRequest()
const shareStatus = ref('')
async function choose(on: boolean) {
  if (!await share.send('/api/mother/messages/share', { doulaId: thread.value.doula!.id, on }, 'PUT')) return
  await refresh()
  shareStatus.value = t(on ? 'messages.share.given' : 'messages.share.taken', { doula: name.value })
}
const composer = useTemplateRef<HTMLElement>('composer')
/** Les derniers messages et le champ d'abord. Ce qui est plus ancien se lit en remontant. */
async function toEnd() {
  await nextTick()
  if (composer.value && messages.value.length) window.scrollTo(0, Math.max(0, composer.value.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + 96))
}
onMounted(toEnd)
</script>

<template>
  <SpaceShell
    home="/espace"
    night
  >
    <UiTop
      :title="thread.isPast ? t('messages.pastTitle', { doula: name }) : name ? t('messages.withDoula', { doula: name }) : t('messages.title')"
      :text="thread.isPast ? t('messages.pastText') : null"
      :back="thread.isPast ? { to: '/espace/messages', label: t('messages.back') } : undefined"
    />
    <div class="cols">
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
          v-if="!messages.length && thread.doula"
          class="empty"
        >
          {{ thread.isPast ? t('messages.noneOld') : t('messages.none', { doula: name }) }}
        </p>
        <MessageList
          :messages="messages"
          :zone="thread.timezone"
          side="mother"
          :name="name"
          :now="clock"
          :edit="thread.writing === 'open' && !thread.isPast ? edit : undefined"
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
          v-if="!thread.isPast"
          ref="composer"
        >
          <MessageComposer
            v-if="thread.writing === 'open'"
            :draft-key="thread.owner"
            :label="t('messages.label')"
            :arrived="messages.map(({ sendId }) => sendId)"
            :pending="pending"
            :problem="problem"
            :minutes="minutes"
            :post="post"
            :refusals="{ changed: t('messages.changed') }"
          />
          <div
            v-else
            class="closed"
          >
            <p>{{ t(!thread.doula && !thread.past.length ? 'messages.noCare' : `messages.${thread.writing}`) }}</p>
            <p>
              <strong>{{ t('messages.urgent') }}</strong> <a
                class="lien"
                :href="paused ? '/numeros' : '/signes-alerte'"
              >{{ t(paused ? 'space.numbers' : 'messages.urgentLink') }}</a>
            </p>
          </div>
        </div>
        <p v-else>
          <strong>{{ t('messages.urgent') }}</strong> <a
            class="lien"
            :href="paused ? '/numeros' : '/signes-alerte'"
          >{{ t(paused ? 'space.numbers' : 'messages.urgentLink') }}</a>
        </p>
      </div>
      <div class="stack-l aside">
        <section v-if="thread.writing === 'open' && !thread.isPast">
          <h2>{{ t('messages.when', { doula: name }) }}</h2>
          <p class="delay">
            <template v-if="thread.backOn">
              {{ t('messages.away', { doula: name, day: formatDay(Date.parse(`${thread.backOn}T12:00:00Z`), 'UTC') }) }}
            </template>
            {{ t('messages.reply', { doula: name, n: thread.replyHours }, thread.replyHours) }}
          </p>
        </section>
        <section
          v-if="thread.past.length && !thread.isPast"
        >
          <h2>{{ t('messages.past') }}</h2>
          <ul>
            <li
              v-for="item in thread.past"
              :key="item.id"
            >
              <NuxtLink
                class="lien"
                :to="`/espace/messages?avec=${item.id}`"
              >{{ t('messages.pastWith', { doula: item.firstName }) }}</NuxtLink>
            </li>
          </ul>
          <template v-if="thread.shared !== null">
            <h3>{{ t('messages.share.title') }}</h3>
            <p>{{ t(thread.shared ? 'messages.share.on' : 'messages.share.off', { doula: name }) }}</p>
            <button
              class="lien"
              type="button"
              :aria-disabled="share.pending.value"
              @click="choose(!thread.shared)"
            >
              {{ thread.shared ? t('messages.share.take') : t('messages.share.give', { doula: name }) }}
            </button>
            <p role="status">
              {{ shareStatus }}
            </p>
            <p>{{ t('messages.share.help') }}</p>
            <AccountNotice
              :problem="share.problem.value === 'changed' ? 'unavailable' : share.problem.value"
              :minutes="share.minutes.value"
            />
          </template>
        </section>
      </div>
    </div>
  </SpaceShell>
</template>

<style scoped>
.cols { margin-top: 0; }
.talk { display: grid; gap: 1.25rem; align-content: start; }
.talk > .lien { justify-self: center; }
.empty { color: var(--gris); }
.aside { align-content: start; }
.delay { margin-top: .375rem; color: var(--gris); }
.closed { display: grid; gap: .5rem; padding: 1.25rem; background: var(--voile); border-radius: 18px; }
.closed p:last-child { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .75rem; }
strong { font-weight: 600; }
.notice { margin: 0; }
h3 { margin-top: 1.25rem; }
[role=status]:not(:empty) { font-weight: 600; }
</style>
