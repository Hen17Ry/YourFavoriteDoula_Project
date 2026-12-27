<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { CONSENT_VERSIONS } from '#shared/utils/consents'

/** Son accord, une seule fois, avant le premier mot écrit. */
const emit = defineEmits<{ accepted: [] }>()
const { t } = useI18n()
const { pending, problem, minutes, send } = useAuthRequest()
const agrees = ref(false), error = ref('')
const box = useTemplateRef('box')
async function accept() {
  error.value = agrees.value ? '' : text.consent.check
  if (error.value) return box.value?.focus()
  if (await send('/api/mother/notebook/consent', { version: CONSENT_VERSIONS.NOTEBOOK })) emit('accepted')
}
</script>

<template>
  <form
    class="consent"
    novalidate
    @submit.prevent="accept"
  >
    <h2>{{ text.consent.title }}</h2>
    <p>{{ t('account.notebook.why') }}</p>
    <p>{{ t('account.notebook.who') }}</p>
    <label class="check">
      <input
        ref="box"
        v-model="agrees"
        type="checkbox"
        :aria-invalid="error ? 'true' : undefined"
        aria-describedby="consent-error"
        @change="error = ''"
      >
      <span>{{ t('account.notebook.consent') }}</span>
    </label>
    <p>{{ t('account.notebook.withdraw') }}</p>
    <p
      id="consent-error"
      class="error"
      role="alert"
    >
      {{ error }}
    </p>
    <AccountNotice
      :problem="problem"
      :minutes="minutes"
    />
    <button
      class="btn"
      :aria-disabled="pending"
    >
      {{ text.consent.action }}
    </button>
  </form>
</template>

<style scoped>
.consent { display: grid; justify-items: start; gap: .75rem; }
h2 { font-size: 1.5rem; }
.error { font-weight: 600; }
.error:empty { display: none; }
</style>
