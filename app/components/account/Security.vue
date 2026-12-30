<script setup lang="ts">
const { t, locale } = useI18n()
/** L'administrateur ne peut pas se le demander à lui-même. */
const isAdmin = useRoute().path.startsWith('/admin')
const { account, refresh, open, confirmIdentity } = useAccount()
const { pending, problem, minutes, send } = useAuthRequest()
const status = useStatus()
const error = ref('')
const factor = computed(() => account.value.twoFactor)
const field = useTemplateRef('field')
const newEmail = ref('')

watch(open, () => {
  error.value = ''
  problem.value = null
})
function finish(message: string) {
  open.value = null
  status.value = message
}

async function changeEmail() {
  status.value = ''
  newEmail.value = field.value!.read()
  error.value = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.value) ? '' : t('auth.email.invalid')
  if (!error.value && await send('/api/account/email', { email: newEmail.value })) {
    newEmail.value = ''
    return finish(t('account.security.emailSent'))
  }
  if (problem.value === 'invalid') error.value = t('auth.email.invalid')
  if (problem.value === 'same') error.value = t('account.security.emailSame')
  if (error.value) field.value?.focus()
}

async function enabled() {
  await refresh()
  finish(t('account.security.enabled'))
}

// La vérification passe avant le code : sinon, le code écrit ici servirait à la vérification et serait refusé ensuite.
const ready = ref(false)
watch(open, async (name) => {
  ready.value = false
  if (name !== 'disable') return
  if (Date.now() < Date.parse(account.value.recentUntil)) ready.value = true
  else if (await confirmIdentity()) ready.value = true
  else open.value = null
})
const code = useTemplateRef('code')
async function disable() {
  const body = code.value!.read()
  if (!body) return
  if (await send('/api/mfa/disable', body)) {
    await refresh()
    return finish(t('account.security.disabled'))
  }
  if (problem.value === 'wrong' || problem.value === 'invalid') code.value!.refuse()
}

const ago = (date: string) => {
  const minutes = Math.floor((Date.now() - Date.parse(date)) / 60_000)
  const format = new Intl.RelativeTimeFormat(locale.value, { numeric: 'auto' })
  if (minutes < 5) return t('account.security.justNow')
  if (minutes < 60) return format.format(-minutes, 'minute')
  return minutes < 24 * 60 ? format.format(-Math.floor(minutes / 60), 'hour') : format.format(-Math.floor(minutes / 24 / 60), 'day')
}
async function closeSession(id?: string) {
  status.value = ''
  if (!await (id ? send('/api/account/sessions/close', { id }) : send('/api/account/sessions/close-others'))) return
  await refresh()
  status.value = t('account.security.closed')
}
</script>

<template>
  <AccountPanel
    :title="t('account.security.title')"
    :status="status"
  >
    <AccountRow
      name="email"
      :label="t('account.security.email')"
      :value="account.email"
      :action="t('account.security.change')"
    >
      <p>{{ t('account.security.emailText') }}</p>
      <form
        novalidate
        @submit.prevent="changeEmail"
      >
        <FormField
          ref="field"
          name="newEmail"
          kind="email"
          :label="t('account.security.newEmail')"
          :initial="newEmail"
          :error="error"
          required
          @input="error = ''"
          @change="newEmail = field!.read()"
        />
        <AccountNotice
          v-if="!error"
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.security.emailSubmit')"
          :pending="pending"
          @cancel="newEmail = ''; open = null"
        />
      </form>
    </AccountRow>

    <AccountRow
      :name="factor.enabled ? 'disable' : 'enable'"
      :label="t('account.security.factor')"
      :value="factor.required ? t(factor.enabled ? 'account.security.requiredOn' : 'account.security.required') : t(factor.enabled ? 'account.security.on' : 'account.security.off')"
      :action="factor.required ? '' : t(factor.enabled ? 'account.security.disable' : 'account.security.enable')"
    >
      <template
        v-if="factor.enabled"
        #value
      >
        <p>{{ t('account.security.codesLeft', { n: factor.recoveryCodes }, factor.recoveryCodes) }}</p>
        <p v-if="factor.required && !factor.recoveryCodes">
          {{ t(isAdmin ? 'admin.codesNone' : 'account.security.codesNone') }}
        </p>
      </template>
      <TwoFactorSetup
        v-if="!factor.enabled"
        embedded
        @done="enabled"
        @cancel="open = null"
      />
      <form
        v-else-if="ready"
        novalidate
        @submit.prevent="disable"
      >
        <p>{{ t('account.security.disableText') }}</p>
        <FactorField ref="code" />
        <AccountNotice
          v-if="problem !== 'invalid'"
          :problem="problem"
          :minutes="minutes"
        />
        <AccountActions
          :label="t('account.security.disableSubmit')"
          :pending="pending"
          @cancel="open = null"
        />
      </form>
    </AccountRow>

    <AccountRow
      name="devices"
      :label="t('account.security.devices')"
      :value="t('account.security.devicesCount', { n: account.sessions.length }, account.sessions.length)"
      :action="t('account.security.see')"
    >
      <ul>
        <li
          v-for="session in account.sessions"
          :key="session.id"
        >
          <span>
            <strong>{{ t(`account.security.device.${session.device}`) }}</strong>
            <span>{{ session.current ? t('account.security.current') : t('account.security.seen', { when: ago(session.seenAt) }) }}</span>
          </span>
          <button
            v-if="!session.current"
            class="lien"
            type="button"
            :aria-label="t('account.security.closeOneLabel', { device: t(`account.security.device.${session.device}`), when: ago(session.seenAt) })"
            @click="closeSession(session.id)"
          >
            {{ t('account.security.closeOne') }}
          </button>
        </li>
      </ul>
      <AccountNotice
        :problem="problem"
        :minutes="minutes"
      />
      <button
        v-if="account.sessions.length > 1"
        class="btn"
        type="button"
        :aria-disabled="pending"
        @click="closeSession()"
      >
        {{ t('account.security.closeOthers') }}
      </button>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
li { display: flex; justify-content: space-between; align-items: center; gap: 1rem; min-height: 3.5rem; padding: .375rem 0; }
li strong { display: block; font-weight: 600; }
.btn { margin-top: 1rem; }
form { display: grid; gap: .75rem; }
</style>
