<script setup lang="ts">
/**
 * Activation d'une application de codes, puis codes de secours. La même pour la doula, à la première connexion,
 * et pour une mère, dans « Mon compte » (`embedded`).
 */
const { embedded = false, returnTo } = defineProps<{ embedded?: boolean, returnTo?: string }>()
const emit = defineEmits<{ done: [next: string], cancel: [], codes: [] }>()
const { t } = useI18n()

const field = useTemplateRef('field')
const heading = useTemplateRef<HTMLElement>('heading')
const error = ref('')
const setup = ref<{ secret: string, qrCode: string, uri: string } | null>(null)
const recoveryCodes = ref<string[]>([])
const next = ref('/')
const { pending, problem, minutes, send } = useAuthRequest()
const tag = embedded ? 'h3' : 'h1'

// Demandé par le navigateur, et non écrit dans la page : la clé n'est dans aucun code HTML.
async function load() {
  setup.value = await send('/api/mfa/setup')
  if (!setup.value && !problem.value) emit('cancel') // elle a renoncé à la vérification
}
onMounted(load)

async function submit() {
  if (!setup.value) return load()
  const code = field.value!.read()
  error.value = code.length === 6 ? '' : t('auth.verify.incomplete')
  if (!error.value) {
    const result = await send<{ recoveryCodes: string[], next: string }>('/api/mfa/activate', { code, returnTo })
    if (result) {
      // La clé a fini de servir : elle quitte aussi la mémoire de la page.
      setup.value = null
      next.value = result.next
      recoveryCodes.value = result.recoveryCodes
      emit('codes')
      await nextTick()
      if (!embedded) window.scrollTo({ top: 0 })
      return heading.value?.focus()
    }
  }
  if (problem.value === 'wrong') {
    error.value = t('auth.activate.wrong')
    field.value?.clear()
  }
  if (error.value) field.value?.focus()
}

const copied = ref('')
async function copy(text: string) {
  copied.value = ''
  await navigator.clipboard.writeText(text).then(() => {
    copied.value = t('auth.activate.copied')
  }).catch(() => {})
}
const spaced = (secret: string) => secret.match(/.{1,4}/g)!.join(' ')
</script>

<template>
  <AuthState
    v-if="problem === 'login'"
    :title="t('auth.ended.title')"
    :text="t('auth.ended.text')"
    :action="t('auth.ended.action')"
    to="/connexion"
  />
  <AuthState
    v-else-if="problem === 'too-many'"
    :title="t('auth.tooMany.title')"
    :text="t('auth.tooMany.text', { n: minutes }, minutes)"
    :action="t('auth.tooMany.action')"
    @action="problem = null"
  />
  <div
    v-else-if="recoveryCodes.length"
    class="setup"
  >
    <component
      :is="tag"
      ref="heading"
      tabindex="-1"
    >
      {{ t('auth.recovery.title') }}
    </component>
    <p>{{ t('auth.recovery.text') }}</p>
    <ul
      class="codes"
      :aria-label="t('auth.recovery.list')"
    >
      <li
        v-for="code in recoveryCodes"
        :key="code"
      >
        {{ code }}
      </li>
    </ul>
    <p>{{ t('auth.recovery.where') }}</p>
    <p>
      <button
        class="lien"
        type="button"
        @click="copy(recoveryCodes.join('\n'))"
      >
        {{ t('auth.recovery.copy') }}
      </button>
      <span
        class="copied"
        role="status"
      >{{ copied }}</span>
    </p>
    <button
      class="btn"
      type="button"
      @click="emit('done', next)"
    >
      {{ t('auth.recovery.submit') }}
    </button>
  </div>
  <div
    v-else
    class="setup"
  >
    <component
      :is="tag"
      v-if="!embedded"
    >
      {{ t('auth.activate.title') }}
    </component>
    <p>{{ embedded ? t('account.security.offText') : t('auth.activate.text') }}</p>
    <p v-if="embedded">
      {{ t('auth.activate.others') }}
    </p>
    <ol>
      <li>{{ t('auth.activate.step1') }}</li>
      <li>
        {{ t('auth.activate.step2') }}
        <span class="qr"><img
          v-if="setup"
          :src="setup.qrCode"
          width="200"
          height="200"
          :alt="t('auth.activate.qr')"
        ></span>
        <span class="key">
          <strong id="key-label">{{ t('auth.activate.key') }}</strong>
          <span
            class="secret"
            aria-labelledby="key-label"
            role="group"
          >{{ setup ? spaced(setup.secret) : '' }}</span>
          <button
            class="lien"
            type="button"
            @click="setup && copy(setup.secret)"
          >
            {{ t('auth.activate.copy') }}
          </button>
          <span
            class="copied"
            role="status"
          >{{ copied }}</span>
        </span>
        <a
          v-if="setup"
          class="lien"
          :href="setup.uri"
        >{{ t('auth.activate.open') }}</a>
      </li>
      <li>{{ t('auth.activate.step3') }}</li>
    </ol>
    <details class="computer">
      <summary>{{ t('auth.activate.noPhone') }}</summary>
      <p>{{ t('auth.activate.computer') }}</p>
    </details>
    <form
      method="post"
      novalidate
      @submit.prevent="submit"
    >
      <FormField
        ref="field"
        name="code"
        kind="code"
        :label="t('auth.activate.label')"
        :error="error"
        required
        @input="error = ''"
      />
      <p
        v-if="problem === 'unavailable'"
        class="notice bad"
        role="alert"
      >
        {{ t('auth.unavailable') }}
      </p>
      <button
        class="btn"
        :aria-busy="pending"
      >
        {{ t('auth.activate.submit') }}
      </button>
    </form>
  </div>
</template>

<style scoped>
h1, h3 { outline: none; }
.setup > * + p { margin-top: .75rem; }
.computer { margin-top: .5rem; }
summary { min-height: 2.75rem; padding: .5rem 0; font-weight: 500; cursor: pointer; }
form { margin-top: 1.25rem; }
.btn { width: 100%; max-width: 26rem; }
ol { display: grid; gap: .75rem; margin: 1.25rem 0 0; padding-left: 1.5rem; list-style: decimal; }
li::marker { font-weight: 600; }
.qr { display: block; width: 200px; height: 200px; margin: .75rem 0; background: #fff; border-radius: 12px; }
.key { display: block; padding: .75rem 1rem .375rem; background: var(--beurre); border-radius: 14px; }
.key strong { display: block; font-weight: 600; }
.secret { display: block; min-height: 3.2em; font-weight: 600; letter-spacing: .04em; user-select: all; }
.copied { margin-left: .75rem; }
.codes { display: grid; grid-template-columns: 1fr 1fr; gap: .375rem 1rem; margin: 1.25rem 0; padding: 1rem; background: var(--beurre); border-radius: 14px; font-size: 1rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.codes li { white-space: nowrap; }
@media (max-width: 26rem) { .codes { grid-template-columns: 1fr; } }
</style>
