<script setup lang="ts">
import { formatDate, formatMoment } from '#shared/utils/zones'

/** Les enregistrements d'une mère : pour elle, ou pour sa doula. Rien du tout s'il n'y en a pas. */
const { side, zone, client } = defineProps<{ side: 'mother' | 'doula', zone: string, client?: string }>()
const { t } = useI18n()
const { data, refresh } = await useFetch(`/api/${side}/recordings`, { query: { id: client }, key: `recordings-${side}-${client ?? ''}` })
type Item = { id: string, state: 'CLOSING' | 'READY' | 'FAILED', startsAt: string, minutes: number | null, expiresAt: string }
const items = computed(() => (data.value ?? []) as Item[])
const { pending, problem, send } = useAuthRequest()
const asked = ref<string | null>(null), status = ref(''), wasShown = ref(false)
watch(items, list => wasShown.value ||= list.length > 0, { immediate: true })
const when = ({ startsAt }: Item) => formatMoment(Date.parse(startsAt), zone)
const heading = useTemplateRef('heading')
async function remove(id: string) {
  if (!await send('/api/mother/recordings/remove', { id })) return
  asked.value = null
  await refresh()
  status.value = t('recordings.removed')
  heading.value?.focus()
}
</script>

<template>
  <section
    v-if="wasShown"
    aria-labelledby="recordings"
  >
    <h2
      id="recordings"
      ref="heading"
      tabindex="-1"
    >
      {{ t('recordings.title') }}
    </h2>
    <p
      class="status"
      role="status"
    >
      {{ status }}
    </p>
    <ul>
      <li
        v-for="item in items"
        :key="item.id"
      >
        <h3>{{ t('recordings.of', { when: when(item) }) }}</h3>
        <p v-if="item.state !== 'READY'">
          {{ t(item.state === 'FAILED' ? 'recordings.failed' : 'recordings.preparing') }}
        </p>
        <template v-else>
          <audio
            controls
            preload="none"
            :src="`/api/recordings/file?id=${item.id}`"
            :aria-label="t('recordings.listen', { when: when(item) })"
          />
          <p class="s">
            <template v-if="item.minutes">
              {{ t('recordings.minutes', { n: item.minutes }, item.minutes) }}.
            </template>
            {{ t('recordings.until', { when: formatDate(Date.parse(item.expiresAt), zone) }) }}
          </p>
        </template>
        <div
          v-if="side === 'mother'"
          class="actions"
        >
          <template v-if="asked !== item.id">
            <a
              v-if="item.state === 'READY'"
              class="lien"
              :href="`/api/recordings/file?id=${item.id}&download=1`"
              :aria-label="t('recordings.about', { action: t('recordings.download'), what: when(item) })"
            >{{ t('recordings.download') }}</a>
            <button
              class="lien"
              type="button"
              :aria-label="t('recordings.about', { action: t('recordings.remove'), what: when(item) })"
              @click="asked = item.id"
            >
              {{ t('recordings.remove') }}
            </button>
          </template>
          <template v-else>
            <p>{{ t('recordings.removeText') }}</p>
            <button
              class="btn line"
              type="button"
              :aria-disabled="pending"
              @click="remove(item.id)"
            >
              {{ t('recordings.removeSure') }}
            </button>
            <button
              class="lien"
              type="button"
              @click="asked = null"
            >
              {{ t('recordings.keep') }}
            </button>
            <p
              v-if="problem"
              role="alert"
            >
              {{ t('recordings.problem') }}
            </p>
          </template>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
ul { display: grid; }
li { display: grid; gap: .5rem; max-width: none; padding: 1rem 0; border-top: 1px solid var(--trait); }
li:first-child { border-top: 0; }
audio { width: 100%; max-width: 32rem; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.25rem; }
.actions p { flex-basis: 100%; }
</style>
