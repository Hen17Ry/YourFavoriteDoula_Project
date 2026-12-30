<script setup lang="ts">
import { getBusinessHours } from '#shared/utils/agenda'
import { formatMoment } from '#shared/utils/zones'

/** « À traiter » : chaque ligne dit le problème et porte son bouton. Puis quatre chiffres, tous comptés dans la base. */
definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/overview')
const overview = useKept(data, error)
const frame = useTemplateRef('frame')
const done = ref(''), picking = ref<string | null>(null)
const { pending, problem, minutes, send } = useAuthRequest(() => frame.value!.confirmIdentity())

/** Les ventes à régler ont chacune leur ligne ; au-delà de cinq, une seule ligne pour le reste. */
const others = computed(() => overview.value.sales.todo - overview.value.toSolve.length)
const count = computed(() => {
  const { nobody, clients, cohorts, invitations, unready, sales, help, toPublish } = overview.value
  return Number(nobody) + Number(overview.value.waiting.waiting > 0) + help.length + sales.todo + Number(sales.late > 0) + Number(sales.expiring > 0) + clients.length + cohorts.length + invitations.length + unready.length + toPublish.length
})
async function handedOver() {
  await refresh()
  picking.value = null
  done.value = t('admin.home.done')
}
async function closeHelp(id: string) {
  const isClosed = await send('/api/admin/help/close', { id })
  if (!isClosed && problem.value !== 'expired') return
  problem.value = null
  await refresh()
  done.value = t('admin.home.helpClosed')
}
/** Un nombre et une durée : ni qui, ni quoi. */
const oldest = computed(() => {
  const { waiting: { since }, now, timezone } = overview.value
  return since ? Math.max(1, getBusinessHours(Date.parse(since), Date.parse(now), timezone)) : 1
})
const figures = computed(() => [
  { key: 'received', value: overview.value.received.map(price => formatPrice(price)).join(' + ') || formatPrice({ amount: 0, currency: 'EUR' }) },
  { key: 'clients', value: overview.value.numbers.clients },
  { key: 'callsWeek', value: overview.value.numbers.callsWeek },
  { key: 'places', value: overview.value.numbers.places },
])
const funnel = computed(() => {
  const { calls, proposals, enrollments } = overview.value.funnel, max = Math.max(1, calls, proposals, enrollments)
  return ([['calls', calls], ['proposals', proposals], ['enrollments', enrollments]] as const).map(([key, n]) => ({ key, n, width: `${n / max * 100}%` }))
})
</script>

<template>
  <AdminPage
    ref="frame"
    :title="count ? t('admin.home.count', { n: count }, count) : t('admin.home.calm')"
    :lead="overview.waiting.waiting ? undefined : t('admin.home.noWait')"
  >
    <template #action>
      <NuxtLink
        class="btn line"
        to="/admin/contenus?sorte=ARTICLE"
      ><span
        class="icon icon-add"
        aria-hidden="true"
      />{{ t('admin.home.write') }}</NuxtLink>
    </template>
    <template #before>
      <p
        class="said"
        role="status"
      >
        {{ done }}
      </p>
    </template>
    <section
      v-if="count"
      :aria-label="t('admin.home.todo')"
    >
      <div class="rows">
        <UiRow
          v-for="item in overview.help"
          :key="item.id"
          :title="t('admin.home.help', { name: item.firstName, when: formatMoment(Date.parse(item.createdAt), overview.timezone) })"
          :text="t('admin.home.helpText')"
          icon="phone"
          tint="rose"
        >
          <AccountNotice
            :problem="problem"
            :minutes="minutes"
          />
          <template #action>
            <button
              class="btn small"
              type="button"
              :aria-disabled="pending"
              @click="closeHelp(item.id)"
            >
              {{ t('admin.home.helpDone') }}
            </button>
          </template>
        </UiRow>
        <UiRow
          v-if="overview.nobody"
          :title="t('admin.home.nobody')"
          :text="t('admin.home.nobodyText')"
          icon="warning"
          tint="rose"
        >
          <template #action>
            <NuxtLink
              class="btn small"
              to="/admin/doulas"
            >
              {{ t('admin.home.seeDoulas') }}
            </NuxtLink>
          </template>
        </UiRow>
        <UiRow
          v-if="overview.waiting.waiting"
          :title="t('admin.home.waiting', { n: overview.waiting.waiting }, overview.waiting.waiting)"
          :text="t('admin.home.waitingText', { n: oldest }, oldest)"
          icon="chat"
          tint="rose"
        >
          <template #action>
            <NuxtLink
              class="btn small"
              to="/admin/doulas"
            >
              {{ t('admin.home.seeDoulas') }}
            </NuxtLink>
          </template>
        </UiRow>
        <UiRow
          v-for="sale in overview.toSolve"
          :key="sale.id"
          :title="sale.client ?? t('admin.sales.gone')"
          :text="sale.isPaused ? t('admin.sales.paused') : t(`admin.sales.attention.${sale.attention}`)"
          icon="sales"
          tint="rose"
        >
          <template #action>
            <NuxtLink
              class="btn small"
              :to="`/admin/ventes/${sale.id}`"
              :aria-label="`${t('admin.home.seeSale')} : ${sale.client ?? t('admin.sales.gone')}`"
            >
              {{ t('admin.home.seeSale') }}
            </NuxtLink>
          </template>
        </UiRow>
        <template
          v-for="[key, n, state, tint] in ([['saleTodo', others, 'todo', 'rose'], ['saleLate', overview.sales.late, 'late', 'abricot'], ['saleExpiring', overview.sales.expiring, 'sent', 'beurre']] as const)"
          :key="key"
        >
          <UiRow
            v-if="n > 0"
            :title="t(`admin.home.${key}`, { n }, n)"
            icon="sales"
            :tint="tint"
          >
            <template #action>
              <NuxtLink
                class="btn line small"
                :to="`/admin/ventes?etat=${state}`"
              >
                {{ t('admin.home.seeSales') }}
              </NuxtLink>
            </template>
          </UiRow>
        </template>
        <UiRow
          v-for="client in overview.clients"
          :key="client.id"
          :title="t('admin.home.client', { name: client.firstName })"
          :text="t('admin.home.clientText', { doula: client.doula })"
          icon="clients"
          tint="brume"
        >
          <AdminClientHandOver
            v-if="picking === client.id"
            :id="client.id"
            class="pick"
            :label="t('admin.home.clientLabel', { name: client.firstName })"
            :options="client.options"
            @done="handedOver"
            @stale="refresh()"
          />
          <template #action>
            <button
              v-if="picking !== client.id"
              class="btn small"
              type="button"
              :aria-label="`${t('admin.home.pickDoula')} : ${client.firstName}`"
              @click="picking = client.id"
            >
              {{ t('admin.home.pickDoula') }}
            </button>
          </template>
        </UiRow>
        <UiRow
          v-for="cohort in overview.cohorts"
          :key="cohort.id"
          :title="t('admin.home.cohort', { name: cohort.name })"
          :text="cohort.next ? t('doula.clients.nextSession', { when: formatMoment(Date.parse(cohort.next), overview.timezone) }) : null"
          icon="cohorts"
          tint="brume"
        >
          <template #action>
            <NuxtLink
              class="btn small"
              to="/admin/groupes"
            >
              {{ t('admin.home.pickDoula') }}
            </NuxtLink>
          </template>
        </UiRow>
        <UiRow
          v-for="content in overview.toPublish"
          :key="content.id"
          :title="t('admin.home.publish', { name: content.name })"
          :text="t('admin.home.publishText')"
          icon="contents"
          tint="lilas"
        >
          <template #action>
            <NuxtLink
              class="btn line small"
              :to="`/admin/contenus/${content.id}`"
              :aria-label="`${t('admin.home.publishAction')} : ${content.name}`"
            >
              {{ t('admin.home.publishAction') }}
            </NuxtLink>
          </template>
        </UiRow>
        <UiRow
          v-for="doula in [...overview.invitations.map(row => ({ ...row, why: t('admin.home.invitation', { name: getDoulaName(row) }) })), ...overview.unready.map(row => ({ ...row, why: `${getDoulaName(row)} ${t(`admin.missing.${row.missing}`)}` }))]"
          :key="doula.id"
          :title="doula.why"
          icon="profile"
          tint="beurre"
        >
          <template #action>
            <NuxtLink
              class="btn line small"
              :to="`/admin/doulas/${doula.id}`"
            >
              {{ t('admin.home.seeDoula', { name: doula.firstName }) }}
            </NuxtLink>
          </template>
        </UiRow>
      </div>
    </section>
    <dl class="figures">
      <div
        v-for="figure in figures"
        :key="figure.key"
      >
        <dt>{{ t(`admin.home.numbers.${figure.key}`) }}</dt>
        <dd>{{ figure.value }}</dd>
      </div>
    </dl>
    <UiSteps />
    <div class="cols">
      <section aria-labelledby="team">
        <h2 id="team">
          {{ t('admin.home.team') }}
        </h2>
        <p
          v-if="!overview.team.length"
          class="quiet"
        >
          {{ t('admin.doulas.none') }}
        </p>
        <table
          v-else
          class="stack"
        >
          <thead>
            <tr>
              <th
                v-for="key in (['doula', 'clients', 'calls', 'state'] as const)"
                :key="key"
                scope="col"
              >
                {{ t(`admin.home.columns.${key}`) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="doula in overview.team"
              :key="doula.id"
            >
              <th scope="row">
                <NuxtLink
                  class="lien"
                  :to="`/admin/doulas/${doula.id}`"
                >
                  {{ getDoulaName(doula) }}
                </NuxtLink>
              </th>
              <td :data-label="t('admin.home.columns.clients')">
                {{ doula.clients }}
              </td>
              <td :data-label="t('admin.home.columns.calls')">
                {{ doula.upcomingCalls }}
              </td>
              <td :data-label="t('admin.home.columns.state')">
                <span
                  class="tag"
                  :class="doula.missing ? 'teinte-beurre' : 'teinte-sauge'"
                >{{ t(doula.missing ? 'admin.home.notBookable' : 'admin.home.bookable') }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      <section aria-labelledby="funnel">
        <h2 id="funnel">
          {{ t('admin.home.funnel.title') }}
        </h2>
        <p class="quiet">
          {{ t('admin.home.funnel.text') }}
        </p>
        <dl class="funnel">
          <div
            v-for="line in funnel"
            :key="line.key"
          >
            <dt>{{ t(`admin.home.funnel.${line.key}`) }}</dt>
            <dd>{{ line.n }}</dd>
            <dd
              class="bar"
              aria-hidden="true"
              :style="{ width: line.width }"
            />
          </div>
        </dl>
      </section>
    </div>
  </AdminPage>
</template>

<style scoped>
.said:not(:empty) { width: fit-content; margin-bottom: 1rem; padding: .375rem .75rem; background: var(--sauge); border-radius: 10px; font-weight: 500; }
.figures { display: grid; grid-template-columns: 1fr 1fr; margin: 1.75rem 0; border-block: 1px solid var(--trait); }
.figures > div { display: grid; align-content: space-between; min-width: 0; padding: 1rem 0; }
.figures > div:nth-child(even) { padding-left: 1.25rem; border-left: 1px solid var(--trait); }
.figures > div:nth-child(n + 3) { border-top: 1px solid var(--trait); }
.figures dt { font-size: .875rem; color: var(--gris); }
.figures dd { margin: .25rem 0 0; font-size: 1.625rem; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
.quiet { color: var(--gris); }
.pick { margin-top: 1rem; }
.cols { margin-top: 1.75rem; }
.funnel { display: grid; gap: .875rem; margin: 1rem 0 0; }
.funnel > div { display: grid; grid-template-columns: 1fr auto; gap: .25rem 1rem; }
.funnel dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
.funnel .bar { grid-column: 1 / -1; height: 1.25rem; min-width: 3px; background: var(--rose); border-radius: 6px; }
@media (min-width: 64rem) {
  .figures { grid-template-columns: repeat(4, 1fr); }
  .figures > div { padding-block: 1.125rem; }
  .figures > div:nth-child(n + 2) { padding-left: 1.5rem; border-top: 0; border-left: 1px solid var(--trait); }
}
</style>
