<script setup lang="ts">
/** Un rappel sur ce téléphone ou cet ordinateur, dix minutes avant. Rien n'est demandé avant son geste. */
const { t } = useI18n()
const { account, refresh, open } = useAccount()
const { pending, problem, minutes, send } = useAuthRequest()
const status = useStatus()
const error = ref('')
const support = ref<'yes' | 'iphone' | 'no' | null>(null), endpoint = ref('')
/** Le navigateur a une adresse, et le serveur la connaît encore : une pause, par exemple, retire les appareils. */
const isOn = computed(() => Boolean(endpoint.value) && account.value.devices.includes(endpoint.value.slice(-24)))
async function look() {
  support.value = canNotify() ? 'yes' : isApple() && !isInstalled() ? 'iphone' : 'no'
  if (support.value !== 'yes' || Notification.permission !== 'granted') return
  const registration = await navigator.serviceWorker.getRegistration()
  endpoint.value = (await registration?.pushManager.getSubscription())?.endpoint ?? ''
}
onMounted(() => look().catch(() => {}))

async function turn(on: boolean) {
  status.value = ''
  error.value = ''
  if (on) {
    const device = await subscribeDevice(account.value.pushKey!)
    if ('problem' in device) return void (error.value = t(`account.device.${device.problem}`))
    if (!await send('/api/account/device', device)) return
    endpoint.value = device.endpoint
  }
  else if (!await send('/api/account/device', { endpoint: endpoint.value }, 'DELETE')) return
  await refresh()
  open.value = null
  status.value = t(on ? 'account.device.savedOn' : 'account.device.savedOff')
}
</script>

<template>
  <AccountPanel
    :title="t('account.device.title')"
    :status="status"
  >
    <AccountRow
      name="device"
      :label="t('account.device.label')"
      :value="t(isOn ? 'account.device.on' : 'account.device.off')"
      :action="t('account.device.edit')"
    >
      <div class="stack">
        <p>{{ t('account.device.text') }}</p>
        <p v-if="support === 'iphone' || support === 'no'">
          {{ t(`account.device.${support}`) }}
        </p>
        <p
          class="error"
          role="alert"
        >
          {{ error }}
        </p>
        <AccountNotice
          v-if="!error"
          :problem="problem"
          :minutes="minutes"
        />
        <button
          v-if="support === 'yes'"
          class="btn"
          :class="{ line: isOn }"
          type="button"
          :aria-disabled="pending"
          @click="turn(!isOn)"
        >
          {{ t(isOn ? 'account.device.turnOff' : 'account.device.turnOn') }}
        </button>
      </div>
    </AccountRow>
  </AccountPanel>
</template>

<style scoped>
.stack { display: grid; justify-items: start; gap: .75rem; }
.error:not(:empty) { font-weight: 600; }
.error:empty { display: none; }
</style>
