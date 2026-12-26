<script setup lang="ts">
import { getBusinessHours } from '#shared/utils/agenda'
import { formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('admin.title')} · ${t('home.title')}`, robots: 'noindex' })
const { data, error, refresh } = await useFetch('/api/admin/overview')
const overview = useKept(data, error)
const SALES = [{ key: 'todo', text: 'saleTodo', state: 'todo' }, { key: 'late', text: 'saleLate', state: 'late' }, { key: 'expiring', text: 'saleExpiring', state: 'sent' }] as const
const check = useTemplateRef('check')
// Confier une cliente demande une vérification récente
provide(recentCheckKey, () => check.value!.ask())
const done = ref('')
const isCalm = computed(() => {
  const { nobody, clients, cohorts, invitations, unready, sales, help } = overview.value
  return !nobody && !help.length && !clients.length && !cohorts.length && !invitations.length && !unready.length && !SALES.some(({ key }) => sales[key])
})
async function handedOver() {
  await refresh()
  done.value = t('admin.home.done')
}
const { pending, problem, minutes, send } = useAuthRequest()
async function closeHelp(id: string) {
  const isClosed = await send('/api/admin/help/close', { id })
  if (!isClosed && problem.value !== 'expired') return
  problem.value = null
  await refresh()
  done.value = t('admin.home.helpClosed')
}
/** Une durée arrondie : ni qui, ni quoi. */
const oldest = computed(() => {
  const { waiting: { since }, now, timezone } = overview.value
  return since ? t('admin.home.wait', { n: getBusinessHours(Date.parse(since), Date.parse(now), timezone) }) : t('admin.home.noWait')
})
const NUMBERS = ['callsToday', 'callsWeek', 'clients', 'cohorts', 'places', 'doulas'] as const
</script>

<template>
  <SpaceHome
    home="/admin"
    :title="t('doula.hello', { name: overview.firstName })"
  >
    <h2>{{ t('admin.home.todo') }}</h2>
    <p
      class="status"
      role="status"
    >
      {{ done }}
    </p>
    <p v-if="isCalm">
      {{ t('admin.home.calm') }}
    </p>
    <ul
      v-else
      class="todo"
    >
      <li
        v-for="item in overview.help"
        :key="item.id"
      >
        <p>{{ t('admin.home.help', { name: item.firstName, when: formatMoment(Date.parse(item.createdAt), overview.timezone) }) }}</p>
        <p>{{ t('admin.home.helpText') }}</p>
        <AccountNotice
          :problem="problem"
          :minutes="minutes"
        />
        <button
          class="lien"
          type="button"
          :aria-disabled="pending"
          @click="closeHelp(item.id)"
        >
          {{ t('admin.home.helpDone') }}
        </button>
      </li>
      <li v-if="overview.nobody">
        <p>{{ t('admin.home.nobody') }}</p>
        <NuxtLink
          class="lien"
          to="/admin/doulas"
        >{{ t('admin.home.seeDoulas') }}</NuxtLink>
      </li>
      <template
        v-for="{ key, text, state } in SALES"
        :key="key"
      >
        <li v-if="overview.sales[key]">
          <p>{{ t(`admin.home.${text}`, { n: overview.sales[key] }, overview.sales[key]) }}</p>
          <NuxtLink
            class="lien"
            :to="`/admin/ventes?etat=${state}`"
          >{{ t('admin.home.seeSales') }}</NuxtLink>
        </li>
      </template>
      <li
        v-for="client in overview.clients"
        :key="client.id"
      >
        <p>{{ t('admin.home.client', { name: client.firstName, doula: client.doula }) }}</p>
        <AdminClientHandOver
          :id="client.id"
          :label="t('admin.home.clientLabel', { name: client.firstName })"
          :options="client.options"
          @done="handedOver"
          @stale="refresh()"
        />
      </li>
      <li
        v-for="cohort in overview.cohorts"
        :key="cohort.id"
      >
        <p>{{ t('admin.home.cohort', { name: cohort.name }) }} {{ cohort.next ? t('doula.clients.next', { when: formatMoment(Date.parse(cohort.next), overview.timezone) }) : '' }}</p>
        <NuxtLink
          class="lien"
          to="/admin/groupes"
        >{{ t('admin.home.seeCohorts') }}</NuxtLink>
      </li>
      <li
        v-for="doula in overview.invitations"
        :key="doula.id"
      >
        <p>{{ t('admin.home.invitation', { name: doula.firstName }) }}</p>
        <NuxtLink
          class="lien"
          :to="`/admin/doulas/${doula.id}`"
        >{{ t('admin.home.seeDoula', { name: doula.firstName }) }}</NuxtLink>
      </li>
      <li
        v-for="doula in overview.unready"
        :key="doula.id"
      >
        <p>{{ doula.firstName }} : {{ t(`admin.missing.${doula.missing}`) }}</p>
        <NuxtLink
          class="lien"
          :to="`/admin/doulas/${doula.id}`"
        >{{ t('admin.home.seeDoula', { name: doula.firstName }) }}</NuxtLink>
      </li>
    </ul>
    <h2>{{ t('admin.home.now') }}</h2>
    <dl>
      <div
        v-for="number in NUMBERS"
        :key="number"
      >
        <dt>{{ t(`admin.home.numbers.${number}`) }}</dt>
        <dd>{{ overview.numbers[number] }}</dd>
      </div>
      <div>
        <dt>{{ t('admin.home.numbers.messages') }}</dt>
        <dd>{{ overview.waiting.waiting }}</dd>
      </div>
      <div>
        <dt>{{ t('admin.home.numbers.oldest') }}</dt>
        <dd>{{ oldest }}</dd>
      </div>
    </dl>
    <AccountIdentity ref="check" />
  </SpaceHome>
</template>

<style scoped>
h2 { margin-top: 2rem; font-size: 1.5rem; }
h2 ~ p { margin-top: .75rem; }
.status:empty { display: none; }
.status { width: fit-content; padding: .25rem .625rem; background: var(--sauge); font-weight: 600; }
.todo { margin-top: .75rem; }
.todo li { display: grid; gap: .5rem; padding: 1rem; background: var(--beurre); border-left: 4px solid var(--action); }
.todo li + li { margin-top: .75rem; }
.todo li > p:first-child { font-weight: 600; }
.todo .lien { width: fit-content; }
dl { margin: .75rem 0 0; }
dl > div { display: flex; justify-content: space-between; gap: 1rem; padding: .625rem 0; border-top: 2px solid var(--rose-clair); }
dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
@media (min-width: 64rem) { dl { display: grid; grid-template-columns: 1fr 1fr; column-gap: 3rem; } }
</style>
