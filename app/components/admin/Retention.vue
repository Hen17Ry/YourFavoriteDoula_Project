<script setup lang="ts">
import type { InternalApi } from 'nitropack/types'
import { nameSchema, RETENTION } from '#shared/utils/admin'

/** Durée de conservation des appels, ou des messages, puis l'effacement automatique, à part. */
const { kind, site, confirm } = defineProps<{ kind: 'calls' | 'messages', site: InternalApi['/api/admin/settings']['get'], confirm: () => Promise<boolean> }>()
const emit = defineEmits<{ done: [message: string], stale: [] }>()
const { t } = useI18n()
const open = inject(openRowKey)!
const isCalls = kind === 'calls'
const text = isCalls
  ? { label: 'admin.settings.retention', help: 'admin.settings.retentionText', purge: 'admin.settings.purge', purgeText: 'admin.settings.purgeText', count: 'admin.settings.purgeCount', confirm: 'admin.settings.purgeConfirm', stop: 'admin.settings.purgeStopText' }
  : { label: 'admin.settings.messageRetention', help: 'admin.settings.messageRetentionText', purge: 'admin.settings.messagePurge', purgeText: 'admin.settings.messagePurgeText', count: 'admin.settings.messagePurgeCount', confirm: 'admin.settings.messagePurgeConfirm', stop: 'admin.settings.messagePurgeStop' }
const active = computed(() => isCalls ? site.activeRetention : site.messages.active)
const isReviewed = computed(() => isCalls ? site.isReviewed : site.messages.isReviewed)
const old = computed(() => isCalls ? site.oldCalls : site.messages.old)
const days = computed(() => isCalls ? site.settings.callRetentionDays ?? site.fallback.callRetentionDays : site.settings.messageRetentionDays ?? site.fallback.messageRetentionDays)
const summary = computed(() => active.value
  ? t(isCalls ? 'admin.settings.retentionOn' : 'admin.settings.messageRetentionOn', { n: active.value })
  : isReviewed.value ? t('admin.settings.retentionReady') : isCalls ? t('admin.settings.retentionOff', { n: days.value ?? '' }) : t('admin.settings.messageRetentionOff'))

const { pending, problem, minutes, send } = useAuthRequest(confirm)
const draft = reactive({ days: '', by: '', on: '' })
const wrong = ref<'days' | 'review' | null>(null)
watch(open, () => {
  const { retentionReviewedBy, retentionReviewedOn, messageRetentionReviewedBy, messageRetentionReviewedOn } = site.settings
  Object.assign(draft, { days: String(days.value ?? ''), by: (isCalls ? retentionReviewedBy : messageRetentionReviewedBy) ?? '', on: (isCalls ? retentionReviewedOn : messageRetentionReviewedOn) ?? '' })
  wrong.value = null
  problem.value = null
}, { immediate: true })
const form = useTemplateRef('form')
async function refuse(what: typeof wrong.value) {
  wrong.value = what
  await nextTick()
  form.value?.querySelector<HTMLElement>('[aria-invalid]')?.focus()
}
async function saveRetention() {
  const n = /^\d{1,4}$/.test(draft.days.trim()) ? Number(draft.days) : 0
  if (n < RETENTION[0] || n > RETENTION[1]) return refuse('days')
  const by = draft.by.trim()
  if (Boolean(by) !== Boolean(draft.on) || (by && !nameSchema.safeParse(by).success) || (draft.on && Date.parse(draft.on) > Date.now())) return refuse('review')
  const patch = isCalls ? { callRetentionDays: n, retentionReviewedBy: by || null, retentionReviewedOn: draft.on || null } : { messageRetentionDays: n, messageRetentionReviewedBy: by || null, messageRetentionReviewedOn: draft.on || null }
  if (await send('/api/admin/settings', patch, 'PUT')) emit('done', t('account.saved'))
}
/** Activer efface pour toujours : un geste à part, avec le nombre. Le serveur refuse si ce nombre a changé. */
async function switchPurge(on: boolean) {
  if (await send(`/api/admin/settings/${isCalls ? 'retention' : 'message-retention'}`, on ? { on, [kind]: old.value } : { on })) emit('done', t(on ? 'admin.settings.purgeStarted' : 'admin.settings.purgeStopped'))
  else if (problem.value === 'changed') emit('stale')
}
</script>

<template>
  <AccountRow
    :name="`${kind}-retention`"
    :label="t(text.label)"
    :action="t('account.edit')"
  >
    <template #value>
      <p>{{ summary }}</p>
    </template>
    <form
      ref="form"
      novalidate
      @submit.prevent="saveRetention"
    >
      <p>{{ t(text.help) }}</p>
      <p v-if="kind === 'calls'">
        {{ t('admin.settings.oldCalls', { n: old }, old) }}
      </p>
      <ContentMark
        v-else
        of="messageRetentionDays"
        tag="p"
      />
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
    :name="`${kind}-purge`"
    :label="t(text.purge)"
    :value="t(active ? 'admin.settings.purgeOn' : 'admin.settings.purgeOff')"
    :action="t(active ? 'admin.settings.purgeStop' : 'admin.settings.purgeStart')"
  >
    <p v-if="!active && !isReviewed">
      {{ t('admin.settings.purgeNotReady') }}
    </p>
    <form
      v-else
      @submit.prevent="switchPurge(!active)"
    >
      <template v-if="active">
        <p>{{ t(text.stop) }}</p>
      </template>
      <template v-else>
        <p>{{ t(text.purgeText) }}</p>
        <p class="count">
          {{ t(text.count, { n: old }, old) }}
        </p>
      </template>
      <AdminNotice
        :problem="problem"
        :minutes="minutes"
      />
      <AccountActions
        :label="active ? t('admin.settings.purgeStopConfirm') : t(text.confirm, { n: old }, old)"
        :pending="pending"
        @cancel="open = null"
      />
    </form>
  </AccountRow>
</template>

<style scoped>
.count { font-weight: 600; }
form { display: grid; gap: 1.25rem; }
.field { max-width: 26rem; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
</style>
