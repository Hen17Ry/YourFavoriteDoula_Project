<script setup lang="ts">
import { nameSchema, RETENTION } from '#shared/utils/admin'
import { LEAD_CHOICES } from '#shared/utils/program'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/settings')
const site = useKept(data, error)
const settings = computed(() => site.value.settings)

const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
const page = useTemplateRef('page')
const { pending, problem, minutes, send } = useAuthRequest(() => page.value!.confirmIdentity())

const NOTICE = [1, 2, 4, 12, 24, 48, 72, 168], DAYS = [7, 14, 30, 60, 90]
const withCurrent = (list: number[], current: number) => [...new Set([...list, current])].sort((a, b) => a - b)
const draft = reactive({ moduleLeadDays: 3, minNoticeHours: 1, openDays: 90, contactEmail: '', days: '', by: '', on: '' })
const wrong = ref<'contact' | 'days' | 'review' | null>(null)
watch(open, () => {
  const { minNoticeHours, openDays, contactEmail, callRetentionDays, retentionReviewedBy, retentionReviewedOn } = settings.value
  Object.assign(draft, { moduleLeadDays: site.value.moduleLeadDays, minNoticeHours, openDays, contactEmail: contactEmail ?? '', days: String(callRetentionDays ?? site.value.fallback.callRetentionDays ?? ''), by: retentionReviewedBy ?? '', on: retentionReviewedOn ?? '' })
  wrong.value = null
  problem.value = null
}, { immediate: true })

const form = useTemplateRef('form')
async function refuse(what: typeof wrong.value) {
  wrong.value = what
  await nextTick()
  form.value?.querySelector<HTMLElement>('[aria-invalid]')?.focus()
}
async function save(patch: Record<string, unknown>) {
  if (!await send('/api/admin/settings', patch, 'PUT')) return
  await refresh()
  open.value = null
  await nextTick()
  status.value = t('account.saved')
}
const saveLimits = () => save({ minNoticeHours: draft.minNoticeHours, openDays: draft.openDays })
function saveContact() {
  const email = draft.contactEmail.trim()
  return email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? refuse('contact') : save({ contactEmail: email || null })
}
function saveRetention() {
  const days = /^\d{1,4}$/.test(draft.days.trim()) ? Number(draft.days) : 0
  if (days < RETENTION[0] || days > RETENTION[1]) return refuse('days')
  const by = draft.by.trim()
  if (Boolean(by) !== Boolean(draft.on) || (by && !nameSchema.safeParse(by).success) || (draft.on && Date.parse(draft.on) > Date.now())) return refuse('review')
  return save({ callRetentionDays: days, retentionReviewedBy: by || null, retentionReviewedOn: draft.on || null })
}
/** Activer efface des appels pour toujours : un geste à part, avec leur nombre. Le serveur refuse si ce nombre a changé. */
async function switchPurge(on: boolean) {
  if (await send('/api/admin/settings/retention', on ? { on, calls: site.value.oldCalls } : { on })) {
    await refresh()
    open.value = null
    await nextTick()
    status.value = t(on ? 'admin.settings.purgeStarted' : 'admin.settings.purgeStopped')
  }
  else if (problem.value === 'changed') await refresh()
}
</script>

<template>
  <AdminPage
    ref="page"
    :title="t('admin.settings.title')"
  >
    <AccountPanel
      :title="t('admin.settings.site')"
      :status="status"
    >
      <AccountRow
        name="limits"
        :label="t('admin.settings.limits')"
        :value="t('admin.settings.limitsValue', { notice: t('doula.hours.minNoticeValue', { n: settings.minNoticeHours }, settings.minNoticeHours), days: t('admin.settings.days', { n: settings.openDays }) })"
        :action="t('account.edit')"
      >
        <form @submit.prevent="saveLimits">
          <p>{{ t('admin.settings.limitsText') }}</p>
          <div class="field">
            <label for="notice">{{ t('admin.settings.notice') }}</label>
            <select
              id="notice"
              v-model="draft.minNoticeHours"
            >
              <option
                v-for="n in withCurrent(NOTICE, settings.minNoticeHours)"
                :key="n"
                :value="n"
              >
                {{ t('doula.hours.minNoticeValue', { n }, n) }}
              </option>
            </select>
          </div>
          <div class="field">
            <label for="openDays">{{ t('admin.settings.openDays') }}</label>
            <select
              id="openDays"
              v-model="draft.openDays"
            >
              <option
                v-for="n in withCurrent(DAYS, settings.openDays)"
                :key="n"
                :value="n"
              >
                {{ t('admin.settings.days', { n }) }}
              </option>
            </select>
          </div>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('account.save')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        name="lead"
        :label="t('admin.settings.lead')"
        :value="t('admin.settings.leadValue', { n: site.moduleLeadDays }, site.moduleLeadDays)"
        :action="t('account.edit')"
      >
        <form @submit.prevent="save({ moduleLeadDays: draft.moduleLeadDays })">
          <p>{{ t('admin.settings.leadText') }}</p>
          <div class="field">
            <label for="lead">{{ t('admin.settings.leadLabel') }}</label>
            <select
              id="lead"
              v-model="draft.moduleLeadDays"
            >
              <option
                v-for="n in withCurrent(LEAD_CHOICES, site.moduleLeadDays)"
                :key="n"
                :value="n"
              >
                {{ t('admin.settings.leadValue', { n }, n) }}
              </option>
            </select>
          </div>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('account.save')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        name="contact"
        :label="t('admin.settings.contact')"
        :value="settings.contactEmail ?? t('admin.settings.noContact')"
        :action="t('account.edit')"
      >
        <form
          ref="form"
          novalidate
          @submit.prevent="saveContact"
        >
          <div class="field">
            <label for="contact">{{ t('admin.settings.contactLabel') }}</label>
            <input
              id="contact"
              v-model="draft.contactEmail"
              type="email"
              inputmode="email"
              autocomplete="off"
              :aria-invalid="wrong === 'contact' ? 'true' : undefined"
              aria-describedby="contact-help contact-error"
              @input="wrong = null"
            >
            <p id="contact-help">
              {{ t('admin.settings.contactHelp') }}
            </p>
            <p
              id="contact-error"
              class="problem"
              role="alert"
            >
              {{ wrong === 'contact' ? t('auth.email.invalid') : '' }}
            </p>
          </div>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('account.save')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        name="retention"
        :label="t('admin.settings.retention')"
        :action="t('account.edit')"
      >
        <template #value>
          <p>{{ site.activeRetention ? t('admin.settings.retentionOn', { n: site.activeRetention }) : t(site.isReviewed ? 'admin.settings.retentionReady' : 'admin.settings.retentionOff', { n: settings.callRetentionDays ?? site.fallback.callRetentionDays }) }}</p>
        </template>
        <form
          ref="form"
          novalidate
          @submit.prevent="saveRetention"
        >
          <p>{{ t('admin.settings.retentionText') }}</p>
          <p>{{ t('admin.settings.oldCalls', { n: site.oldCalls }, site.oldCalls) }}</p>
          <div class="field">
            <label for="days">{{ t('admin.settings.retentionDays') }}</label>
            <input
              id="days"
              v-model="draft.days"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              :aria-invalid="wrong === 'days' ? 'true' : undefined"
              aria-describedby="days-error"
              @input="wrong = null"
            >
            <p
              id="days-error"
              class="problem"
              role="alert"
            >
              {{ wrong === 'days' ? t('admin.settings.retentionError', { min: RETENTION[0], max: RETENTION[1] }) : '' }}
            </p>
          </div>
          <div class="field">
            <label for="by">{{ t('admin.settings.reviewedBy') }}</label>
            <input
              id="by"
              v-model="draft.by"
              type="text"
              maxlength="80"
              autocomplete="off"
              :aria-invalid="wrong === 'review' ? 'true' : undefined"
              aria-describedby="review-error"
              @input="wrong = null"
            >
          </div>
          <div class="field">
            <label for="on">{{ t('admin.settings.reviewedOn') }}</label>
            <input
              id="on"
              v-model="draft.on"
              type="date"
              aria-describedby="review-error"
              @input="wrong = null"
            >
            <p
              id="review-error"
              class="problem"
              role="alert"
            >
              {{ wrong === 'review' ? t('admin.settings.reviewError') : '' }}
            </p>
          </div>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('account.save')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        name="purge"
        :label="t('admin.settings.purge')"
        :value="t(site.activeRetention ? 'admin.settings.purgeOn' : 'admin.settings.purgeOff')"
        :action="t(site.activeRetention ? 'admin.settings.purgeStop' : 'admin.settings.purgeStart')"
      >
        <p v-if="!site.activeRetention && !site.isReviewed">
          {{ t('admin.settings.purgeNotReady') }}
        </p>
        <form
          v-else
          @submit.prevent="switchPurge(!site.activeRetention)"
        >
          <template v-if="site.activeRetention">
            <p>{{ t('admin.settings.purgeStopText') }}</p>
          </template>
          <template v-else>
            <p>{{ t('admin.settings.purgeText') }}</p>
            <p class="count">
              {{ t('admin.settings.purgeCount', { n: site.oldCalls }, site.oldCalls) }}
            </p>
          </template>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="site.activeRetention ? t('admin.settings.purgeStopConfirm') : t('admin.settings.purgeConfirm', { n: site.oldCalls }, site.oldCalls)"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
.count { font-weight: 600; }
form { display: grid; gap: 1.25rem; }
.field { max-width: 26rem; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
</style>
