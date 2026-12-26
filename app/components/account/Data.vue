<script setup lang="ts">
import { CONSENT_VERSIONS, DELETE_WORD } from '#shared/utils/consents'

const { t } = useI18n()
const { account, refresh, open, removed } = useAccount()
const { pending, problem, minutes, send } = useAuthRequest()
const status = useStatus()
/** Seulement pour prévenir : le serveur arrête tout, même si cette lecture échoue. */
const { data: purchases } = useFetch('/api/mother/purchases', { lazy: true, server: false })
const hasInstallments = computed(() => purchases.value?.purchases.some(({ payments }) => payments.some(({ status }) => status === 'PENDING' || status === 'FAILED')) ?? false)
const word = ref('')
const error = ref('')
const input = useTemplateRef('input')
/** Ligne concernée par la dernière demande : son message s'affiche au bon endroit. */
const last = ref<'marketing' | 'export' | 'delete'>('marketing')

async function saveMarketing(event: Event) {
  const box = event.target as HTMLInputElement
  const accepts = box.checked
  last.value = 'marketing'
  status.value = ''
  if (await send('/api/account/marketing', { accepts, version: CONSENT_VERSIONS.MARKETING }, 'PUT')) {
    await refresh()
    status.value = t(accepts ? 'account.data.marketingOn' : 'account.data.marketingOff')
  }
  // La case montre toujours ce qui est vraiment enregistré.
  else box.checked = !accepts
}

async function download() {
  last.value = 'export'
  status.value = ''
  const data = await send<object>('/api/account/export')
  if (!data) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: `mes-donnees-${new Date().toISOString().slice(0, 10)}.json` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  status.value = t('account.data.exported')
}

async function remove() {
  last.value = 'delete'
  error.value = word.value.trim().toLowerCase() === DELETE_WORD ? '' : t('account.data.wordError')
  if (error.value) return input.value?.focus()
  if (await send('/api/account/delete', { confirmation: word.value })) {
    forgetDrafts()
    removed.value = true
  }
}
</script>

<template>
  <AccountPanel
    :title="t('account.data.title')"
    :status="status"
  >
    <AccountRow name="marketing">
      <template #value>
        <label class="check">
          <input
            type="checkbox"
            name="marketing"
            :checked="account.mother!.marketing"
            aria-describedby="marketing-help"
            @change="saveMarketing"
          >
          <span>{{ t('account.data.marketing') }}</span>
        </label>
        <p id="marketing-help">
          {{ t('account.data.marketingHelp') }}
        </p>
        <AccountNotice
          v-if="last === 'marketing'"
          :problem="problem"
          :minutes="minutes"
        />
      </template>
    </AccountRow>

    <AccountRow
      name="export"
      :label="t('account.data.export')"
      :value="t('account.data.exportText')"
    >
      <template #value>
        <button
          class="lien"
          type="button"
          :aria-disabled="pending"
          @click="download"
        >
          {{ t('account.data.exportAction') }}
        </button>
        <AccountNotice
          v-if="last === 'export'"
          :problem="problem"
          :minutes="minutes"
        />
      </template>
    </AccountRow>

    <AccountRow
      name="delete"
      :label="t('account.data.delete')"
      :value="t('account.data.deleteValue')"
      :action="t('account.data.deleteAction')"
    >
      <template v-if="hasInstallments">
        <h3>{{ t('account.data.installments') }}</h3>
        <p class="notice">
          {{ t('account.data.installmentsText') }}
        </p>
      </template>
      <h3>{{ t('account.data.erased') }}</h3>
      <p>{{ t('account.data.erasedText') }}</p>
      <h3>{{ t('account.data.kept') }}</h3>
      <p>{{ t('account.data.keptText') }}</p>
      <p>{{ t('account.data.copyFirst') }}</p>
      <form
        novalidate
        @submit.prevent="remove"
      >
        <div class="field">
          <label for="word">{{ t('account.data.word') }}</label>
          <input
            id="word"
            ref="input"
            v-model="word"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            :aria-invalid="error ? 'true' : undefined"
            aria-describedby="word-error"
            @input="error = ''"
          >
          <p
            id="word-error"
            class="error"
            role="alert"
          >
            {{ error }}
          </p>
        </div>
        <AccountNotice
          v-if="last === 'delete'"
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.data.deleteSubmit')"
          :pending="pending"
          @cancel="word = ''; open = null"
        />
      </form>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
h3 { font-weight: 600; }
h3:not(:first-child) { margin-top: 1rem; }
</style>
