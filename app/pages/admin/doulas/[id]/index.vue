<script setup lang="ts">
import { formatMoment, getZoneCity } from '#shared/utils/zones'

definePageMeta({ access: 'admin' })
const { t } = useI18n()
const id = useRoute().params.id as string
const { data, error, refresh } = await useFetch('/api/admin/doulas/detail', { query: { id } })
const doula = useKept(data, error)
const name = computed(() => doula.value.firstName)

const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
const page = useTemplateRef('page')
const { pending, problem, minutes, send } = useAuthRequest(() => page.value!.confirmIdentity())
async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
}
async function invite() {
  if (await send('/api/admin/doulas/invite', { firstName: doula.value.firstName, email: doula.value.email })) await finish(t('admin.doulas.invited'))
}
async function cancelInvitation() {
  if (await send('/api/admin/doulas/cancel-invitation', { id })) await navigateTo('/admin/doulas')
}

// La vérification passe avant le code : sinon, le code écrit ici servirait à la vérification et serait refusé ensuite.
const ready = ref(false)
const code = useTemplateRef('code')
const codeError = ref('')
watch(open, async (row) => {
  ready.value = false
  codeError.value = ''
  problem.value = null
  if (row !== 'factor') return
  const account = await $fetch('/api/account').catch(() => null)
  if (account && (Date.now() < Date.parse(account.recentUntil) || await page.value!.confirmIdentity())) ready.value = true
  else open.value = null
})
async function resetFactor() {
  const value = code.value!.read()
  if (value.length === 6 && await send('/api/admin/doulas/reset-factor', { id, code: value })) return finish(t('admin.doulas.factorDone', { name: name.value }))
  if (value.length === 6 && problem.value !== 'wrong') return
  problem.value = null
  codeError.value = t('admin.doulas.codeError')
  code.value?.clear()
  code.value?.focus()
}
</script>

<template>
  <AdminPage
    ref="page"
    :title="name"
    :back="{ to: '/admin/doulas', label: t('space.team') }"
    two
  >
    <AccountPanel :title="t('admin.doulas.state')">
      <dl>
        <div>
          <dt>{{ t('admin.doulas.access') }}</dt>
          <dd>{{ doula.invitationExpired ? t('admin.doulas.expired') : t(`admin.doulas.statuses.${doula.status}`) }}</dd>
          <dd v-if="doula.invitationEnds && !doula.invitationExpired">
            {{ t('admin.doulas.until', { when: formatMoment(Date.parse(doula.invitationEnds), getBrowserZone()) }) }}
          </dd>
          <dd v-if="doula.missing">
            {{ t(`admin.missing.${doula.missing}`) }}
          </dd>
        </div>
        <div>
          <dt>{{ t('doula.calls.email') }}</dt>
          <dd>{{ doula.email }}</dd>
        </div>
        <div v-if="doula.status !== 'INVITED'">
          <dt>{{ t('account.profile.timezone') }}</dt>
          <dd>{{ getZoneCity(doula.timezone) }}</dd>
        </div>
        <template v-if="doula.status !== 'INVITED'">
          <div
            v-for="number in (['upcomingCalls', 'recentCalls', 'cohorts', 'clients'] as const)"
            :key="number"
          >
            <dt>{{ t(`admin.doulas.numbers.${number}`) }}</dt>
            <dd>{{ doula[number] }}</dd>
          </div>
        </template>
      </dl>
    </AccountPanel>
    <AccountPanel
      :title="t('admin.doulas.actions')"
      :status="status"
    >
      <AccountRow
        v-if="doula.status !== 'ACTIVE'"
        name="invite"
        :label="t(doula.status === 'INVITED' ? 'admin.doulas.resend' : 'admin.doulas.back')"
        :value="t(doula.status === 'INVITED' ? 'admin.doulas.resendText' : 'admin.doulas.backText')"
        :action="t('admin.doulas.send')"
      >
        <form @submit.prevent="invite">
          <p>{{ t('admin.doulas.inviteTo', { email: doula.email }) }}</p>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.doulas.inviteSubmit')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="doula.status === 'INVITED'"
        name="cancel"
        :label="t('admin.doulas.cancel')"
        :value="t('admin.doulas.cancelText')"
        :action="t('admin.doulas.remove')"
      >
        <form @submit.prevent="cancelInvitation">
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.doulas.cancelSubmit')"
            :pending="pending"
            :back="t('admin.doulas.keep')"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <AccountRow
        v-if="doula.status === 'ACTIVE' && doula.hasTwoFactor"
        name="factor"
        :label="t('admin.doulas.factor')"
        :value="t('admin.doulas.factorText')"
        :action="t('admin.doulas.factorAction')"
      >
        <form
          v-if="ready"
          novalidate
          @submit.prevent="resetFactor"
        >
          <p>{{ t('admin.doulas.factorHow', { name }) }}</p>
          <FormField
            ref="code"
            name="code"
            kind="code"
            :label="t('admin.doulas.code')"
            :error="codeError"
            required
            @input="codeError = ''"
          />
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="t('admin.doulas.factorSubmit')"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <div
        v-if="doula.status === 'ACTIVE'"
        class="stop"
      >
        <div>
          <h3>{{ t('admin.doulas.stop') }}</h3>
          <p>{{ t('admin.doulas.stopText') }}</p>
        </div>
        <NuxtLink
          class="lien"
          :to="`/admin/doulas/${id}/arret`"
          :aria-label="`${t('admin.doulas.stopAction')} : ${t('admin.doulas.stop')}`"
        >{{ t('admin.doulas.stopAction') }}</NuxtLink>
      </div>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
dl { margin: .5rem 0 1rem; }
dl > div { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0 1.5rem; padding: .625rem 0; }
dl > div + div { border-top: 1px solid var(--trait); }
dt { color: var(--gris); }
h3 { font-size: inherit; font-weight: 600; }
dd { grid-column: 2; margin: 0; text-align: right; overflow-wrap: anywhere; }
form { display: grid; gap: 1rem; }
.stop { display: flex; justify-content: space-between; align-items: center; gap: 1rem; min-height: 4rem; padding: .625rem 0; }
.row + .stop { border-top: 1px solid var(--trait); }
.stop .lien { flex: none; }
</style>
