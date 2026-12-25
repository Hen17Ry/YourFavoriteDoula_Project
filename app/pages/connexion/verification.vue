<script setup lang="ts">
definePageMeta({ access: 'verify' })
const { t } = useI18n()
useSeoMeta({ title: () => `${t('auth.verify.title')} · ${t('home.title')}`, robots: 'noindex' })

const { query } = useRoute()
const field = useTemplateRef('field')
const heading = useTemplateRef<HTMLElement>('heading')
const recovery = ref(false)
const error = ref('')
const { pending, problem, minutes, send } = useAuthRequest()

async function submit() {
  const value = field.value!.read()
  const returnTo = query.retour?.toString()
  error.value = recovery.value || value.length === 6 ? '' : t('auth.code.incomplete')
  if (!error.value) {
    const result = await send<{ next: string }>('/api/mfa/verify', recovery.value ? { recoveryCode: value, returnTo } : { code: value, returnTo })
    if (result) return openPage(result.next)
  }
  if (problem.value === 'wrong' || problem.value === 'invalid') error.value = t(recovery.value ? 'auth.verify.recoveryWrong' : 'auth.verify.wrong')
  if (!recovery.value && problem.value === 'wrong') field.value?.clear()
  if (error.value) field.value?.focus()
}

async function toggle() {
  recovery.value = !recovery.value
  error.value = ''
  await nextTick()
  heading.value?.focus()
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
      v-else-if="problem === 'login'"
      :title="t('auth.ended.title')"
      :text="t('auth.ended.text')"
      :action="t('auth.ended.action')"
      to="/connexion"
    />
    <template v-else>
      <h1
        ref="heading"
        tabindex="-1"
      >
        {{ t(recovery ? 'auth.verify.recoveryTitle' : 'auth.verify.title') }}
      </h1>
      <p>{{ t(recovery ? 'auth.verify.recoveryText' : 'auth.verify.text') }}</p>
      <form
        method="post"
        novalidate
        @submit.prevent="submit"
      >
        <FormField
          :key="String(recovery)"
          ref="field"
          :name="recovery ? 'recovery' : 'code'"
          :kind="recovery ? 'text' : 'code'"
          :label="t(recovery ? 'auth.verify.recoveryLabel' : 'auth.verify.label')"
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
          {{ t('auth.verify.submit') }}
        </button>
      </form>
    </template>
    <template
      v-if="problem !== 'login'"
      #after
    >
      <p class="links">
        <button
          class="lien"
          type="button"
          @click="toggle"
        >
          {{ t(recovery ? 'auth.verify.useApp' : 'auth.verify.useRecovery') }}
        </button>
        <LogoutButton :label="t('auth.leave')" />
      </p>
    </template>
  </AuthWindow>
</template>

<style scoped>
form { margin-top: 1.75rem; }
.btn { width: 100%; }
.links { display: flex; flex-wrap: wrap; gap: 0 1.5rem; }
</style>
