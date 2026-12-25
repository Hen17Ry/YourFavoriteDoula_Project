<script setup lang="ts">
definePageMeta({ access: 'setup' })
const { t } = useI18n()
const recoveryCodes = ref<string[]>([])
useSeoMeta({ title: () => `${t(recoveryCodes.value.length ? 'auth.recovery.title' : 'auth.activate.title')} · ${t('home.title')}`, robots: 'noindex' })

const { query } = useRoute()
const field = useTemplateRef('field')
const heading = useTemplateRef<HTMLElement>('heading')
const error = ref('')
const setup = ref<{ secret: string, qrCode: string, uri: string } | null>(null)
const next = ref('/')
const { pending, problem, minutes, send } = useAuthRequest()

// Demandé par le navigateur, et non écrit dans la page : le secret n'est dans aucun code HTML.
const load = async () => {
  setup.value = await send('/api/mfa/setup')
}
onMounted(load)

async function submit() {
  if (!setup.value) return load()
  const code = field.value!.read()
  error.value = code.length === 6 ? '' : t('auth.code.incomplete')
  if (!error.value) {
    const result = await send<{ recoveryCodes: string[], next: string }>('/api/mfa/activate', { code, returnTo: query.retour?.toString() })
    if (result) {
      next.value = result.next
      recoveryCodes.value = result.recoveryCodes
      await nextTick()
      window.scrollTo({ top: 0 })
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
  <AuthWindow>
    <AuthState
      v-if="problem === 'too-many'"
      :title="t('auth.tooMany.title')"
      :text="t('auth.tooMany.text', { n: minutes }, minutes)"
      :action="t('auth.tooMany.action')"
      @action="problem = null"
    />
    <AuthState
      v-else-if="problem === 'login'"
      :title="t('auth.ended.title')"
      :text="t('auth.ended.text')"
      :action="t('auth.ended.action')"
      to="/connexion"
    />
    <template v-else-if="recoveryCodes.length">
      <h1
        ref="heading"
        tabindex="-1"
      >
        {{ t('auth.recovery.title') }}
      </h1>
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
        @click="openPage(next)"
      >
        {{ t('auth.recovery.submit') }}
      </button>
    </template>
    <template v-else>
      <h1>{{ t('auth.activate.title') }}</h1>
      <p>{{ t('auth.activate.text') }}</p>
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
          <details v-if="setup">
            <summary>{{ t('auth.activate.manual') }}</summary>
            <p>
              <a
                class="lien"
                :href="setup.uri"
              >{{ t('auth.activate.open') }}</a>
            </p>
            <p>{{ t('auth.activate.key') }}</p>
            <p class="secret">
              {{ spaced(setup.secret) }}
            </p>
            <button
              class="lien"
              type="button"
              @click="copy(setup.secret)"
            >
              {{ t('auth.activate.copy') }}
            </button>
            <span
              class="copied"
              role="status"
            >{{ copied }}</span>
          </details>
        </li>
        <li>{{ t('auth.activate.step3') }}</li>
      </ol>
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
          class="notice"
          role="alert"
        >
          {{ t('auth.unavailable') }}
        </p>
        <button
          class="btn"
          :aria-disabled="pending"
        >
          {{ t('auth.activate.submit') }}
        </button>
      </form>
    </template>
    <template
      v-if="!recoveryCodes.length && problem !== 'login'"
      #after
    >
      <LogoutButton :label="t('auth.leave')" />
    </template>
  </AuthWindow>
</template>

<style scoped>
form { margin-top: 1.25rem; }
.btn { width: 100%; }
ol { display: grid; gap: .75rem; margin-top: 1.25rem; padding-left: 1.5rem; list-style: decimal; }
li::marker { font-weight: 600; }
.qr { display: block; width: 200px; height: 200px; margin: .75rem 0 .25rem; background: #fff; }
summary { display: flex; align-items: center; min-height: 2.75rem; font-weight: 600; text-decoration: underline; text-underline-offset: 5px; cursor: pointer; }
.secret { font-weight: 600; letter-spacing: .04em; user-select: all; }
.copied { margin-left: .75rem; }
.codes { display: grid; grid-template-columns: 1fr 1fr; gap: .375rem 1rem; margin: 1.25rem 0; padding: 1rem; background: var(--beurre); font-size: 1rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.codes li { white-space: nowrap; }
@media (max-width: 26rem) { .codes { grid-template-columns: 1fr; } }
</style>
