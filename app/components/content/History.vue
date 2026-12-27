<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import type { Body, Field } from '#shared/utils/content-fields'

/** Toutes les versions gardées : comparer, puis reprendre. Reprendre fait un brouillon, jamais une publication. */
const { id, fields, body, writable } = defineProps<{ id: string, fields: readonly Field[], body: Body, writable: boolean }>()
const emit = defineEmits<{ restored: [number: number] }>()
const { localeProperties } = useI18n()
const { data: versions, error, refresh } = await useFetch('/api/contents/versions', { query: { id }, server: false })
const { pending, problem, minutes, send } = useAuthRequest()
const shown = shallowRef<{ id: string, number: number, body: Body } | null>(null)
const when = (date: string) => new Intl.DateTimeFormat(localeProperties.value.language, { dateStyle: 'long', timeStyle: 'short' }).format(new Date(date))
async function compare(version: string) {
  if (shown.value?.id === version) return void (shown.value = null)
  const found = await $fetch('/api/contents/version', { query: { id, version } }).catch(() => null)
  if (found) shown.value = { id: version, ...found }
}
async function restore(number: number) {
  if (!await send('/api/contents/restore', { id, version: shown.value!.id })) return
  shown.value = null
  emit('restored', number)
  await refresh()
}
</script>

<template>
  <div class="history">
    <p
      v-if="error"
      class="notice"
      role="alert"
    >
      {{ text.problems.expired }}
    </p>
    <p v-else-if="versions && !versions.length">
      {{ text.history.none }}
    </p>
    <ol>
      <li
        v-for="version in versions ?? []"
        :key="version.id"
      >
        <p>
          <strong>{{ text.history.version.replace('{n}', String(version.number)) }}</strong> <span
            v-if="version.isOnline"
            class="tag on"
          >{{ text.history.online }}</span> <span
            v-if="version.review"
            class="tag"
          >{{ version.review.decision === 'APPROVED' ? text.history.approved : text.history.changes }}</span>
        </p>
        <p>{{ text.history.by.replace('{date}', when(version.createdAt)).replace('{name}', version.by ?? text.conflict.someone) }}</p>
        <button
          class="lien"
          type="button"
          :aria-expanded="shown?.id === version.id"
          :aria-label="`${text.history.compare} : ${text.history.version.replace('{n}', String(version.number))}`"
          @click="compare(version.id)"
        >
          {{ text.history.compare }}
        </button>
        <div
          v-if="shown?.id === version.id"
          class="detail"
        >
          <ContentDiff
            :fields="fields"
            :before="shown.body"
            :after="body"
          />
          <template v-if="writable">
            <p>{{ text.history.restoreHelp }}</p>
            <AccountNotice
              :problem="problem"
              :minutes="minutes"
            />
            <button
              class="btn"
              type="button"
              :aria-disabled="pending"
              @click="restore(version.number)"
            >
              {{ text.history.restore }}
            </button>
          </template>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
ol { margin: 0; padding: 0; list-style: none; }
li { padding: .75rem 0; border-top: 2px solid var(--rose-clair); }
.tag { padding: 0 .5rem; background: var(--beurre); font-size: 1rem; font-weight: 600; }
.on { background: var(--sauge); }
.detail { display: grid; justify-items: start; gap: 1rem; padding: .75rem 0; }
</style>
