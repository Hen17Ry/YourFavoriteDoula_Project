<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'

/** Arrêter l'accès d'une doula : tout ce qu'elle laisse, et qui le reprend, avant de confirmer. */
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const id = useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/admin/doulas/departure', { query: { id } })
const list = useKept(data, error)
const name = computed(() => list.value.doula.firstName)

const KINDS = ['calls', 'cohorts', 'clients'] as const
const choices = ref<Record<string, string>>({})
// Une doula libre est proposée d'avance. Après une relecture, un choix encore possible est gardé.
watch(list, ({ calls, cohorts, clients }) => {
  choices.value = Object.fromEntries([...calls, ...cohorts, ...clients].map(({ id, options }) => {
    const kept = choices.value[id]
    const isKept = kept === '' || options.some(option => option.id === kept && option.fit !== 'busy')
    return [id, isKept ? kept! : options.find(({ fit }) => fit === 'free')?.id ?? '']
  }))
}, { immediate: true })
const cancelled = computed(() => list.value.calls.filter(({ id }) => !choices.value[id]).length)
const later = computed(() => [...list.value.cohorts, ...list.value.clients].filter(({ id }) => !choices.value[id]).length)
/** Rendez-vous de clientes qui tombent sur une heure déjà prise chez la doula choisie. */
const clashes = computed(() => [...list.value.cohorts, ...list.value.clients].reduce((sum, { id, options }) => sum + (options.find(option => option.id === choices.value[id])?.clashes ?? 0), 0))
const isEmpty = computed(() => KINDS.every(kind => !list.value[kind].length))

const page = useTemplateRef('page')
const { pending, problem, minutes, send } = useAuthRequest(() => page.value!.confirmIdentity())
async function submit() {
  const pick = (rows: { id: string }[]) => rows.map(({ id }) => ({ id, to: choices.value[id] || null }))
  if (await send('/api/admin/doulas/disable', { id, calls: pick(list.value.calls), cohorts: pick(list.value.cohorts), clients: pick(list.value.clients) })) return navigateTo(`/admin/doulas/${id}`)
  const why = problem.value
  if (why === 'changed' || why === 'taken') await refresh()
}
</script>

<template>
  <AdminPage
    ref="page"
    :title="t('admin.stop.title', { name })"
    :lead="t('admin.stop.lead')"
    :back="{ to: `/admin/doulas/${id}`, label: name }"
  >
    <form @submit.prevent="submit">
      <AccountPanel
        v-if="list.calls.length"
        :title="t('admin.stop.calls')"
      >
        <p>{{ t('admin.stop.zone', { city: getZoneCity(list.timezone) }) }}</p>
        <div
          v-for="call in list.calls"
          :key="call.id"
          class="item"
        >
          <p><strong>{{ formatMoment(Date.parse(call.startsAt), list.timezone) }}</strong> {{ call.firstName }}</p>
          <AdminDoulaSelect
            v-model="choices[call.id]!"
            :label="t('admin.stop.callFor', { name: call.firstName })"
            :options="call.options"
            :none="t('admin.stop.cancel')"
          />
        </div>
      </AccountPanel>
      <AccountPanel
        v-if="list.cohorts.length"
        :title="t('admin.stop.cohorts')"
      >
        <div
          v-for="cohort in list.cohorts"
          :key="cohort.id"
          class="item"
        >
          <p><strong>{{ cohort.name }}</strong> {{ t('admin.stop.enrolled', { n: cohort.enrolled }, cohort.enrolled) }}</p>
          <AdminDoulaSelect
            v-model="choices[cohort.id]!"
            :label="t('admin.stop.callFor', { name: cohort.name })"
            :options="cohort.options"
            :none="t('admin.stop.later')"
          />
        </div>
      </AccountPanel>
      <AccountPanel
        v-if="list.clients.length"
        :title="t('admin.stop.clients')"
      >
        <div
          v-for="client in list.clients"
          :key="client.id"
          class="item"
        >
          <p><strong>{{ client.firstName }}</strong> {{ t('admin.stop.appointments', { n: client.appointments }, client.appointments) }}</p>
          <AdminDoulaSelect
            v-model="choices[client.id]!"
            :label="t('admin.stop.callFor', { name: client.firstName })"
            :options="client.options"
            :none="t('admin.stop.later')"
          />
        </div>
      </AccountPanel>
      <AccountPanel :title="t('admin.stop.confirm')">
        <ul>
          <li v-if="isEmpty">
            {{ t('admin.stop.nothing', { name }) }}
          </li>
          <li>{{ t('admin.stop.cut', { name }) }}</li>
          <li v-if="cancelled">
            {{ t('admin.stop.cancelled', { n: cancelled }, cancelled) }}
          </li>
          <li v-if="clashes">
            {{ t('admin.stop.clashes', { n: clashes }, clashes) }}
          </li>
          <li v-if="later">
            {{ t('admin.stop.waiting', { n: later }, later) }}
          </li>
          <li v-if="!isEmpty">
            {{ t('admin.stop.mails') }}
          </li>
          <li v-if="list.clients.length || list.cohorts.length">
            {{ t('admin.stop.messages') }}
          </li>
        </ul>
        <AdminNotice
          :problem="problem"
          :minutes="minutes"
        />
        <div class="end">
          <button
            class="btn danger"
            :aria-disabled="pending"
          >
            {{ pending ? t('account.saving') : t('admin.stop.submit', { name }) }}
          </button>
          <NuxtLink
            class="lien"
            :to="`/admin/doulas/${id}`"
          >{{ t('account.cancel') }}</NuxtLink>
        </div>
      </AccountPanel>
    </form>
  </AdminPage>
</template>

<style scoped>
.end .btn { overflow-wrap: anywhere; }
form { display: grid; gap: 1.5rem; }
.item { display: grid; gap: .75rem; padding: 1rem 0; }
.item + .item { border-top: 1px solid var(--trait); }
.item strong { display: block; font-weight: 600; }
.item strong::first-letter { text-transform: uppercase; }
ul { margin-bottom: 1rem; }
li { position: relative; padding: .25rem 0 .25rem 1.25rem; }
li::before { content: ''; position: absolute; left: 0; top: .85em; width: .5rem; height: .5rem; background: var(--rose); }
.end { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.75rem; padding: .5rem 0 1rem; }
@media (min-width: 64rem) { .item { grid-template-columns: 1fr 22rem; align-items: center; } }
</style>
