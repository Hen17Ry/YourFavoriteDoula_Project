<script setup lang="ts">
import { formatDay, formatMoment } from '#shared/utils/zones'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/cohorts')
const list = useKept(data, error)
const current = computed(() => list.value.cohorts.filter(({ isOver }) => !isOver).reverse())
const over = computed(() => list.value.cohorts.filter(({ isOver }) => isOver))
type Cohort = typeof list.value.cohorts[number]

const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
const { pending, problem, minutes, send } = useAuthRequest()
const now = Date.now()
const removing = ref(false)
watch(open, () => {
  removing.value = false
  problem.value = null
})
async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
}
async function remove(id: string) {
  if (await send('/api/admin/cohorts/remove', { id })) await finish(t('admin.cohorts.removed'))
}
const next = ({ sessions }: Cohort) => sessions.find(({ startsAt, status }) => status === 'SCHEDULED' && Date.parse(startsAt) > Date.now())
const day = (date: string) => formatDay(Date.parse(date), list.value.timezone)
</script>

<template>
  <AdminPage
    :title="t('admin.cohorts.title')"
    :lead="t('admin.cohorts.lead')"
  >
    <AccountPanel
      :title="t('admin.cohorts.current')"
      :status="status"
    >
      <AccountRow
        name="new"
        :label="t('admin.cohorts.new')"
        :value="list.doulas.length ? '' : t('admin.cohorts.noDoula')"
        :action="list.doulas.length && list.offers.length ? t('admin.cohorts.open') : ''"
      >
        <AdminCohortForm
          :data="list"
          @done="finish"
          @cancel="open = null"
        />
      </AccountRow>
      <p
        v-if="!current.length"
        class="empty"
      >
        {{ t('admin.cohorts.none') }}
      </p>
      <AccountRow
        v-for="cohort in current"
        :key="cohort.id"
        :name="cohort.id"
        :label="cohort.name"
        :action="t('account.edit')"
      >
        <template #value>
          <p>{{ t('admin.cohorts.line', { doula: cohort.doula.firstName, n: cohort.enrolled, max: cohort.capacity }) }}</p>
          <p v-if="next(cohort)">
            {{ t('doula.clients.next', { when: formatMoment(Date.parse(next(cohort)!.startsAt), list.timezone) }) }}
          </p>
          <p
            class="tag"
            :class="cohort.status"
          >
            {{ t('admin.cohorts.status') }} {{ t(`admin.cohorts.statuses.${cohort.status}`).toLowerCase() }}
          </p>
          <p
            v-if="cohort.doula.staffStatus !== 'ACTIVE'"
            class="tag"
          >
            {{ t('admin.cohorts.orphan') }}
          </p>
        </template>
        <AdminCohortForm
          :cohort="cohort"
          :data="list"
          @done="finish"
          @cancel="open = null"
        />
        <div
          v-if="cohort.isLinked"
          class="dates"
        >
          <h3>{{ t('admin.cohorts.dates') }}</h3>
          <div
            v-for="session in cohort.sessions.filter(item => Date.parse(item.startsAt) > now || item.status === 'CANCELLED')"
            :key="session.id + session.startsAt + session.status"
          >
            <p>
              <strong>{{ t('admin.cohorts.session', { n: session.position }) }}</strong> {{ formatMoment(Date.parse(session.startsAt), list.timezone) }}<template v-if="session.status === 'CANCELLED'">
                , {{ t('doula.session.off').toLowerCase() }}
              </template>
            </p>
            <AgendaSession
              :session="session"
              :zone="list.timezone"
              side="admin"
              @done="finish"
            />
          </div>
        </div>
        <template v-if="!cohort.isLinked">
          <button
            v-if="!removing"
            class="lien"
            type="button"
            @click="removing = true"
          >
            {{ t('admin.cohorts.remove') }}
          </button>
          <form
            v-else
            @submit.prevent="remove(cohort.id)"
          >
            <p>{{ t('admin.cohorts.removeText') }}</p>
            <AdminNotice
              :problem="problem"
              :minutes="minutes"
            />
            <AccountActions
              :label="t('admin.cohorts.removeSubmit')"
              :pending="pending"
              :back="t('admin.cohorts.keep')"
              @cancel="removing = false"
            />
          </form>
        </template>
      </AccountRow>
    </AccountPanel>
    <AccountPanel
      v-if="over.length"
      :title="t('admin.cohorts.over')"
    >
      <AccountRow
        v-for="cohort in over"
        :key="cohort.id"
        :name="cohort.id"
        :label="cohort.name"
        :value="t('admin.cohorts.ended', { doula: cohort.doula.firstName, day: day(cohort.endsAt) })"
      />
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.empty { padding: 1rem 0 1.5rem; }
.tag { width: fit-content; margin-top: .25rem; padding: 0 .5rem; font-weight: 600; background: var(--beurre); }
.tag.OPEN { background: var(--sauge); }
.tag.CLOSED { background: var(--rose-peche); }
.lien { margin-top: .75rem; }
.dates { margin-top: 1.5rem; }
h3 { font-size: 1.1875rem; font-weight: 600; }
.dates > div { padding: .75rem 0 .25rem; border-top: 2px solid var(--rose-clair); }
.dates h3 + div { margin-top: .5rem; }
.dates strong { font-weight: 600; }
</style>
