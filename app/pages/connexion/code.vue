<script setup lang="ts">
import { formatTime } from '#shared/utils/zones'

definePageMeta({ access: 'guest' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.code.title')} · ${t('home.title')}`, robots: 'noindex' })

const { query } = useRoute()
const email = useLoginEmail(), signup = useSignup(), held = useHeldCall()
const again = held.value ? '/reserver' : { path: signup.value ? '/inscription' : '/connexion', query }
// Une autre connexion, plus tard dans la même visite, ne parle plus de cette heure
onBeforeRouteLeave(() => {
  held.value = null
})
const until = computed(() => held.value && formatTime(Date.parse(held.value.until), getBrowserZone()))
const field = useTemplateRef('field')
const error = ref('')
const { pending, problem, minutes, send } = useAuthRequest()

async function submit() {
  if (pending.value) return
  const code = field.value!.read()
  error.value = code.length === 6 ? '' : t('auth.code.incomplete')
  if (!error.value) {
    const result = await send<{ next: string }>('/api/auth/code', { code, returnTo: query.retour?.toString() })
    if (result) return openPage(result.next)
  }
  if (problem.value === 'wrong') {
    error.value = t('auth.code.wrong')
    field.value?.clear()
  }
  if (error.value) field.value?.focus()
}

// La même attente pour tout le monde : elle ne dit rien du compte.
const wait = ref(30)
const resent = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  timer = setInterval(() => wait.value > 0 && wait.value--, 1000)
})
onBeforeUnmount(() => clearInterval(timer))

async function resend() {
  if (wait.value > 0) return
  resent.value = false
  if (held.value) {
    const result = await send<{ until: string }>('/api/calls/book', held.value.body)
    if (!result) return
    held.value = { ...held.value, until: result.until }
  }
  else if (!await (signup.value ? send('/api/auth/signup', { ...signup.value }) : send('/api/auth/start', { email: email.value, returnTo: query.retour?.toString() }))) return
  wait.value = 30
  resent.value = true
}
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
      v-else-if="problem === 'expired' || problem === 'blocked'"
      :title="t(`auth.${problem}.title`)"
      :text="t(`auth.${problem}.text`)"
      :action="t(`auth.${problem}.action`)"
      @action="navigateTo(again)"
    />
    <template v-else>
      <h1>{{ t(held ? 'auth.code.titleHeld' : 'auth.code.title') }}</h1>
      <template v-if="held">
        <p><strong>{{ held.when }}</strong></p>
        <p>{{ t('auth.code.held', { time: until ?? '', email }) }}</p>
      </template>
      <p v-else>
        {{ signup ? t('auth.code.textNew', { email }) : email ? t('auth.code.textFor', { email }) : t('auth.code.text') }}
      </p>
      <form
        method="post"
        novalidate
        @submit.prevent="submit"
      >
        <FormField
          ref="field"
          name="code"
          kind="code"
          :label="t('auth.code.label')"
          :error="error"
          required
          @input="error = ''"
        />
        <p
          v-if="problem === 'unavailable' || problem === 'taken' || problem === 'full' || problem === 'other'"
          class="notice bad"
          role="alert"
        >
          {{ t(problem === 'unavailable' ? 'auth.unavailable' : 'auth.code.lost') }}
        </p>
        <button
          class="btn"
          :aria-busy="pending"
        >
          {{ t(held ? 'auth.code.submitHeld' : 'auth.code.submit') }}
        </button>
      </form>
    </template>
    <template
      v-if="!problem || ['wrong', 'unavailable', 'taken', 'full', 'other'].includes(problem)"
      #after
    >
      <p role="status">
        {{ resent ? t('auth.code.resent') : t('auth.code.nothing') }}
      </p>
      <p class="links">
        <button
          v-if="email"
          class="lien"
          type="button"
          :aria-disabled="wait > 0"
          @click="resend"
        >
          {{ wait > 0 ? t('auth.code.resendIn', { n: wait }) : t('auth.code.resend') }}
        </button>
        <NuxtLink
          class="lien"
          :to="again"
        >{{ t(held ? 'auth.code.changeHeld' : 'auth.code.change') }}</NuxtLink>
      </p>
    </template>
  </AuthWindow>
</template>

<style scoped>
.btn { width: 100%; }
.links { display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
.links [aria-disabled='true'] { font-weight: 400; text-decoration: none; }
</style>
