<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'
import type { InternalApi } from 'nitropack/types'

definePageMeta({ access: 'admin' })
const { t, te } = useI18n()
type Page = InternalApi['/api/admin/journal']['get']
type Event = Page['events'][number]
const { data, error } = await useFetch('/api/admin/journal')
const first = useKept(data, error)
const events = shallowRef(first.value.events)
const next = ref(first.value.next)
const pending = ref(false), failed = ref(false)
async function more() {
  if (pending.value) return
  pending.value = true
  failed.value = false
  try {
    const page = await $fetch<Page>('/api/admin/journal', { query: { before: next.value } })
    events.value = [...events.value, ...page.events]
    next.value = page.next
  }
  catch {
    failed.value = true
  }
  pending.value = false
}

const when = (date: string) => formatMoment(Date.parse(date), first.value.timezone)
const what = ({ action, target, content }: Event) => t(`admin.journal.actions.${action}`, { target: target ?? t('admin.journal.gone'), content: content ?? t('admin.journal.gone') })
function write(key: string, value: unknown) {
  if (key === 'priceCents') return (Number(value) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })
  if (key === 'status') return t(`admin.cohorts.statuses.${String(value)}`)
  if (value === null) return t('admin.journal.empty')
  return typeof value === 'boolean' ? t(value ? 'admin.journal.yes' : 'admin.journal.no') : String(value)
}
/** Des phrases courtes, à partir de nombres, de dates et d'états : le journal ne contient pas de texte libre. */
function details({ action, doula, details: { changes = {}, fields = [], startsAt, content: _, version, ...counts } }: Event): string[] {
  return [
    ...doula ? [t(`admin.journal.${['call_cancelled', 'cohort_deleted'].includes(action) ? 'with' : 'to'}`, { name: doula })] : [],
    ...version ? [t('admin.journal.version', { n: version })] : [],
    ...startsAt ? [t('admin.journal.at', { when: when(startsAt) })] : [],
    ...Object.entries(counts).filter(([key, n]) => Number(n) > 0 && te(`admin.journal.counts.${key}`)).map(([key, n]) => t(`admin.journal.counts.${key}`, { n: Number(n) }, Number(n))),
    ...Object.entries(changes).map(([key, pair]) => t('admin.journal.change', { name: t(`admin.journal.names.${key}`), before: write(key, pair?.[0]), after: write(key, pair?.[1]) })),
    ...fields.map(field => t(`admin.journal.fields.${field}`)),
  ]
}
</script>

<template>
  <AdminPage
    :title="t('admin.journal.title')"
    :lead="t('admin.journal.lead', { city: getZoneCity(first.timezone) })"
  >
    <AccountPanel :title="t('admin.journal.list')">
      <p v-if="!events.length">
        {{ t('admin.journal.none') }}
      </p>
      <ol v-else>
        <li
          v-for="event in events"
          :key="event.id"
        >
          <time :datetime="event.at">{{ when(event.at) }}</time>
          <div>
            <strong>{{ what(event) }}</strong>
            <p
              v-for="line in details(event)"
              :key="line"
            >
              {{ line }}
            </p>
          </div>
          <span>{{ event.byServer ? t('admin.journal.server') : t('admin.journal.by', { name: event.actor ?? t('admin.journal.gone') }) }}</span>
        </li>
      </ol>
      <p
        v-if="failed"
        class="notice"
        role="alert"
      >
        {{ t('admin.calls.failed') }}
      </p>
      <button
        v-if="next"
        class="lien"
        type="button"
        :aria-disabled="pending"
        @click="more"
      >
        {{ t('admin.journal.more') }}
      </button>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
ol { margin: 0; padding: 0 0 .5rem; list-style: none; }
li { display: grid; gap: .125rem 2rem; padding: .875rem 0; }
li + li { border-top: 2px solid var(--rose-clair); }
strong { font-weight: 600; }
time::first-letter { text-transform: uppercase; }
.notice { margin: .5rem 0; }
.lien { margin-bottom: .75rem; }
@media (min-width: 64rem) { li { grid-template-columns: 17rem 1fr 11rem; } }
</style>
