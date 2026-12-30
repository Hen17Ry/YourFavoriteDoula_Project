<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'doula' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('doula.messages.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error, refresh } = await useFetch('/api/doula/messages')
const list = useKept(data, error)
const when = (date: string) => formatMoment(Date.parse(date), list.value.timezone)
// La liste se relit quand la page redevient visible, et toutes les minutes
let timer: ReturnType<typeof setInterval> | undefined
const follow = () => document.visibilityState === 'visible' && refresh()
onMounted(() => {
  timer = setInterval(follow, 60_000)
  document.addEventListener('visibilitychange', follow)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', follow)
})
</script>

<template>
  <SpaceShell home="/doula">
    <UiTop :title="t('doula.messages.title')">
      <template #action>
        <NuxtLink
          class="btn line"
          to="/doula/messages/reponses"
        >
          {{ t('doula.templates.title') }}
        </NuxtLink>
      </template>
    </UiTop>
    <div class="cols">
      <div>
        <UiEmpty
          v-if="!list.threads.length"
          icon="chat"
          :title="t('doula.messages.noneTitle')"
          :text="t('doula.messages.none')"
        />
        <div
          v-else
          class="rows"
        >
          <UiRow
            v-for="thread in list.threads"
            :key="thread.id"
            :title="thread.cohort ? `${thread.firstName}, ${thread.cohort}` : thread.firstName"
            :text="thread.waiting ? t('doula.since', { when: when(thread.waitingSince!) }) : thread.lastAt ? t('doula.messages.last', { when: when(thread.lastAt) }) : t('doula.messages.quiet')"
            :initial="thread.firstName"
            :tint="thread.waiting ? 'rose' : 'lilas'"
            :to="`/doula/messages/${thread.id}`"
          >
            <p
              v-if="thread.waiting"
              class="tag"
              :class="thread.isLate ? 'teinte-beurre' : 'teinte-rose'"
            >
              {{ t('doula.messages.waits', { n: thread.waiting }, thread.waiting) }}{{ thread.isLate ? `, ${t('doula.late').toLowerCase()}` : '' }}
            </p>
          </UiRow>
        </div>
      </div>
      <MessageHelp
        :asked="list.help?.createdAt ?? null"
        :zone="list.timezone"
        @done="refresh()"
      />
    </div>
  </SpaceShell>
</template>

<style scoped>
.cols { margin-top: 0; }
.tag { margin-top: .375rem; }
</style>
