<script setup lang="ts">
/** « On vérifie que c'est toi » : s'ouvre au moment d'une action sensible, qui repart ensuite toute seule. */
const { t } = useI18n()
// Ailleurs que dans « Mon compte », le code vient toujours de l'application : l'adresse ne sert pas.
const account = inject(accountKey, null)?.account
const { pending, problem, minutes, send } = useAuthRequest()
const dialog = useTemplateRef('dialog')
const code = useTemplateRef('code')
const method = ref<'app' | 'email' | null>(null)
const wait = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
let answer: ((confirmed: boolean) => void) | undefined
let confirmed = false

async function start() {
  const result = await send<{ method: 'app' | 'email' }>('/api/account/verify/start')
  if (!result) return
  method.value = result.method
  clearInterval(timer)
  wait.value = 30
  timer = setInterval(() => wait.value > 0 && wait.value--, 1000)
  await nextTick()
  code.value?.focus()
}
onBeforeUnmount(() => clearInterval(timer))

function ask(): Promise<boolean> {
  confirmed = false
  method.value = null
  dialog.value!.showModal()
  void start()
  return new Promise((resolve) => {
    answer = resolve
  })
}
defineExpose({ ask })

async function submit() {
  const body = code.value?.read()
  if (!body) return
  if (await send('/api/account/verify', body)) {
    confirmed = true
    return dialog.value!.close()
  }
  if (problem.value === 'wrong' || problem.value === 'invalid') code.value?.refuse(method.value === 'email' ? t('account.check.wrong') : undefined)
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="check-title"
    @close="answer?.(confirmed)"
  >
    <h2 id="check-title">
      {{ t('account.check.title') }}
    </h2>
    <form
      novalidate
      @submit.prevent="method ? submit() : start()"
    >
      <template v-if="method">
        <p>{{ method === 'app' ? t('account.check.app') : t('account.check.email', { email: account?.email ?? '' }) }}</p>
        <FactorField
          ref="code"
          :only-code="method === 'email'"
        />
      </template>
      <AccountNotice
        v-if="problem !== 'invalid'"
        :problem="problem"
        :minutes="minutes"
      />
      <AccountActions
        :label="t(method ? 'account.check.submit' : 'account.check.retry')"
        :pending="pending"
        @cancel="dialog!.close()"
      />
    </form>
    <button
      v-if="method === 'email'"
      class="lien"
      type="button"
      :aria-disabled="wait > 0"
      @click="wait === 0 && start()"
    >
      {{ wait > 0 ? t('account.check.resendIn', { n: wait }) : t('account.check.resend') }}
    </button>
  </dialog>
</template>

<style scoped>
dialog { width: min(30rem, 100vw - 1.5rem); max-height: 94dvh; margin: auto; padding: 1.5rem 1.25rem; overflow: auto; color: inherit; background: linear-gradient(var(--aube), var(--craie) 8rem); border: 0; border-bottom: 12px solid var(--rose); }
dialog::backdrop { background: rgb(58 46 74 / .6); }
h2 { font-size: 1.75rem; }
form { display: grid; gap: .75rem; margin-top: .75rem; }
.lien { margin-top: .5rem; }
.lien[aria-disabled='true'] { font-weight: 400; text-decoration: none; }
@media (min-width: 48rem) { dialog { padding: 2.25rem 2rem; } }
</style>
