<script setup lang="ts">
import { CALL_LENGTHS } from '#shared/utils/calls'
import { LEAD_CHOICES } from '#shared/utils/program'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const { data, error, refresh } = await useFetch('/api/admin/settings')
const site = useKept(data, error)
const settings = computed(() => site.value.settings)

const open = ref<string | null>(null)
provide(openRowKey, open)
/** Un message par partie : il s'affiche là où l'on vient d'enregistrer. */
const statuses = { calls: useStatusOf(open), care: useStatusOf(open), site: useStatusOf(open), retention: useStatusOf(open) }
type Part = keyof typeof statuses
const partOf = (name: string | null): Part => name === 'limits' || name === 'length' || name === 'absences' || name === 'backup' || name === 'recording' ? 'calls' : name === 'lead' || name === 'reply' ? 'care' : name === 'contact' ? 'site' : 'retention'
const page = useTemplateRef('page')
const { pending, problem, minutes, send } = useAuthRequest(() => page.value!.confirmIdentity())

const NOTICE = [1, 2, 4, 12, 24, 48, 72, 168], DAYS = [7, 14, 30, 60, 90], REPLY = [24, 48, 72], ABSENCES = [1, 2, 3, 4], KEPT = [7, 14, 30, 60, 90]
const withCurrent = (list: number[], current: number) => [...new Set([...list, current])].sort((a, b) => a - b)
const draft = reactive({ moduleLeadDays: 3, callMinutes: 20, minNoticeHours: 1, openDays: 90, replyHours: 24, absenceLimit: 2, recordingDays: 30, contactEmail: '' })
const wrong = ref<'contact' | null>(null)
watch(open, () => {
  const { callMinutes, minNoticeHours, openDays, replyHours, absenceLimit, recordingDays, contactEmail } = settings.value
  Object.assign(draft, { moduleLeadDays: site.value.moduleLeadDays, callMinutes, minNoticeHours, openDays, replyHours, absenceLimit, recordingDays, contactEmail: contactEmail ?? '' })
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
  await finish(t('account.saved'))
}
const saveLimits = () => save({ minNoticeHours: draft.minNoticeHours, openDays: draft.openDays })
function saveContact() {
  const email = draft.contactEmail.trim()
  return email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? refuse('contact') : save({ contactEmail: email || null })
}
async function finish(message: string) {
  const part = partOf(open.value)
  await refresh()
  open.value = null
  await nextTick()
  statuses[part].value = message
}
</script>

<template>
  <AdminPage
    ref="page"
    :title="t('admin.settings.title')"
  >
    <AccountPanel
      :title="t('admin.settings.parts.calls')"
      :status="statuses.calls.value"
    >
      <AccountRow
        name="length"
        :label="t('admin.settings.length')"
        :value="t('doula.hours.breakValue', { n: settings.callMinutes }, settings.callMinutes)"
        :action="t('account.edit')"
      >
        <form @submit.prevent="save({ callMinutes: draft.callMinutes })">
          <p>{{ t('admin.settings.lengthText') }}</p>
          <div class="field">
            <label for="length">{{ t('admin.settings.lengthLabel') }}</label>
            <select
              id="length"
              v-model="draft.callMinutes"
            >
              <option
                v-for="n in CALL_LENGTHS"
                :key="n"
                :value="n"
              >
                {{ t('doula.hours.breakValue', { n }, n) }}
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
        name="absences"
        :label="t('admin.settings.absences')"
        :value="t('admin.settings.absencesValue', { n: settings.absenceLimit }, settings.absenceLimit)"
        :action="t('account.edit')"
      >
        <form @submit.prevent="save({ absenceLimit: draft.absenceLimit })">
          <p>{{ t('admin.settings.absencesText') }}</p>
          <div class="field">
            <label for="absences">{{ t('admin.settings.absencesLabel') }}</label>
            <select
              id="absences"
              v-model="draft.absenceLimit"
            >
              <option
                v-for="n in withCurrent(ABSENCES, settings.absenceLimit)"
                :key="n"
                :value="n"
              >
                {{ t('admin.settings.absencesValue', { n }, n) }}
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
        name="backup"
        :label="t('admin.settings.backup')"
        :value="t(settings.backupLinkEnabledAt ? 'admin.settings.backupOn' : 'admin.settings.backupOff')"
        :action="t('account.edit')"
      >
        <form @submit.prevent="save({ backupLink: !settings.backupLinkEnabledAt })">
          <p>{{ t('admin.settings.backupText') }}</p>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t(settings.backupLinkEnabledAt ? 'admin.settings.backupStop' : 'admin.settings.backupStart')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        name="recording"
        :label="t('admin.settings.recording')"
        :value="settings.recordingEnabledAt ? t('admin.settings.recordingOn', { n: settings.recordingDays }, settings.recordingDays) : t('admin.settings.recordingOff')"
        :action="t('account.edit')"
      >
        <form @submit.prevent="save({ recordingDays: draft.recordingDays })">
          <p>{{ t('admin.settings.recordingText') }}</p>
          <p>{{ t('admin.settings.recordingAccess') }}</p>
          <p>{{ t('admin.settings.recordingLegal') }}</p>
          <p
            v-if="!site.isRecorderReady"
            class="notice"
          >
            {{ t('admin.settings.recordingMissing') }}
          </p>
          <button
            v-if="settings.recordingEnabledAt || site.isRecorderReady"
            class="btn line switch"
            type="button"
            :aria-disabled="pending"
            @click="save({ recording: !settings.recordingEnabledAt })"
          >
            {{ t(settings.recordingEnabledAt ? 'admin.settings.recordingStop' : 'admin.settings.recordingStart') }}
          </button>
          <div class="field">
            <label for="recording-days">{{ t('admin.settings.recordingDays') }}</label>
            <select
              id="recording-days"
              v-model="draft.recordingDays"
              aria-describedby="recording-days-help"
            >
              <option
                v-for="n in withCurrent(KEPT, settings.recordingDays)"
                :key="n"
                :value="n"
              >
                {{ t('admin.settings.recordingDaysValue', { n }, n) }}
              </option>
            </select>
            <p id="recording-days-help">
              {{ t('admin.settings.recordingDaysHelp') }}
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
    </AccountPanel>
    <AccountPanel
      :title="t('admin.settings.parts.care')"
      :status="statuses.care.value"
    >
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
        name="reply"
        :label="t('admin.settings.reply')"
        :value="t('admin.settings.replyValue', { n: settings.replyHours }, settings.replyHours)"
        :action="t('account.edit')"
      >
        <form @submit.prevent="save({ replyHours: draft.replyHours })">
          <p>{{ t('admin.settings.replyText') }}</p>
          <div class="field">
            <label for="reply">{{ t('admin.settings.replyLabel') }}</label>
            <select
              id="reply"
              v-model="draft.replyHours"
            >
              <option
                v-for="n in withCurrent(REPLY, settings.replyHours)"
                :key="n"
                :value="n"
              >
                {{ t('admin.settings.replyValue', { n }, n) }}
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
    </AccountPanel>
    <AccountPanel
      :title="t('admin.settings.parts.site')"
      :status="statuses.site.value"
    >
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
    </AccountPanel>
    <AccountPanel
      :title="t('admin.settings.parts.retention')"
      :status="statuses.retention.value"
    >
      <AdminRetention
        v-for="kind in (['calls', 'messages'] as const)"
        :key="kind"
        :kind="kind"
        :site="site"
        :confirm="() => page!.confirmIdentity()"
        @done="finish"
        @stale="refresh()"
      />
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
form { display: grid; gap: 1.25rem; }
.field { max-width: 26rem; }
.problem { font-weight: 500; color: var(--alerte); }
.problem:empty { display: none; }
</style>
