<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'
import { inviteSchema } from '#shared/utils/admin'

definePageMeta({ access: 'admin' })
const words = text.reviewers
const { data, error, refresh } = await useFetch('/api/admin/reviewers')
const list = useKept(data, error)
type Reviewer = typeof list.value[number]
const open = ref<string | null>(null)
provide(openRowKey, open)
const status = useStatusOf(open)
const page = useTemplateRef('page')
const { pending, problem, minutes, send } = useAuthRequest(() => page.value!.confirmIdentity())
const errors = reactive({ firstName: '', email: '', domain: '' }), domain = ref<'HEALTH' | 'LEGAL' | ''>('')
const firstName = useTemplateRef('firstName'), email = useTemplateRef('email')
const { t } = useI18n()
async function finish(message: string) {
  await refresh()
  open.value = null
  await nextTick()
  status.value = message
}
async function invite() {
  const values = { firstName: firstName.value!.read(), email: email.value!.read() }, wrong = inviteSchema.safeParse(values).error?.issues.map(({ path }) => path[0]) ?? []
  errors.firstName = wrong.includes('firstName') ? t('account.profile.firstNameError') : ''
  errors.email = wrong.includes('email') ? t('auth.email.invalid') : ''
  errors.domain = domain.value ? '' : words.domainError
  if (errors.firstName) return firstName.value!.focus()
  if (errors.email) return email.value!.focus()
  if (errors.domain) return
  if (await send('/api/admin/reviewers/invite', { ...values, domain: domain.value })) await finish(words.invited)
}
async function again({ firstName, email, domain }: Reviewer) {
  if (await send('/api/admin/reviewers/invite', { firstName, email, domain })) await finish(words.invited)
}
async function stop(id: string) {
  if (await send('/api/admin/reviewers/disable', { id })) await finish(words.stopped)
}
const about = (person: Reviewer) => [words.domains[person.domain as 'HEALTH'], person.publicName ? `${person.publicName}, ${person.title}` : person.status === 'ACTIVE' ? words.noName : '', person.publicName && !person.showsName ? words.hidden : ''].filter(Boolean).join('. ')
const stateOf = (person: Reviewer) => person.isExpired ? words.expired : person.isNew ? words.isNew : words.statuses[person.status]
</script>

<template>
  <AdminPage
    ref="page"
    :title="t('space.team')"
    :lead="words.lead"
  >
    <template #before>
      <AdminTeamTabs current="reviewers" />
    </template>
    <AccountPanel
      :title="words.team"
      :status="status"
    >
      <AccountRow
        name="invite"
        main
        :label="words.invite"
        :value="open === 'invite' ? '' : words.inviteHelp"
        :action="words.action"
      >
        <form
          novalidate
          @submit.prevent="invite"
        >
          <p>{{ words.text }}</p>
          <FormField
            ref="firstName"
            name="firstName"
            kind="text"
            required
            :label="words.firstName"
            :error="errors.firstName"
            @input="errors.firstName = ''"
          />
          <FormField
            ref="email"
            name="email"
            kind="email"
            autocomplete="off"
            required
            :label="words.email"
            :error="errors.email"
            @input="errors.email = ''"
          />
          <fieldset aria-describedby="domain-error">
            <legend>{{ words.domain }}</legend>
            <label
              v-for="(label, key) in words.domains"
              :key="key"
              class="check"
            ><input
              v-model="domain"
              type="radio"
              name="domain"
              :value="key"
              @change="errors.domain = ''"
            > <span>{{ label }}</span></label>
          </fieldset>
          <p
            id="domain-error"
            class="wrong"
            role="alert"
          >
            {{ errors.domain }}
          </p>
          <AdminNotice
            :problem="problem"
            :minutes="minutes"
          />
          <AccountActions
            :label="words.submit"
            :pending="pending"
            @cancel="open = null"
          />
        </form>
      </AccountRow>
      <p
        v-if="!list.length"
        class="none"
      >
        {{ words.none }}
      </p>
      <AccountRow
        v-for="person in list"
        :key="person.id"
        :name="person.id"
        :label="person.firstName"
        :value="`${stateOf(person)}. ${about(person)}`"
        :action="t('account.edit')"
      >
        <p>{{ person.email }}</p>
        <AdminNotice
          :problem="problem"
          :minutes="minutes"
        />
        <div class="acts">
          <button
            v-if="person.status !== 'ACTIVE'"
            class="lien"
            type="button"
            :aria-disabled="pending"
            @click="again(person)"
          >
            {{ words.again }}
          </button>
          <template v-if="person.status !== 'DISABLED'">
            <p>{{ words.stopText }}</p>
            <button
              class="btn"
              type="button"
              :aria-disabled="pending"
              @click="stop(person.id)"
            >
              {{ words.stop }}
            </button>
          </template>
        </div>
      </AccountRow>
    </AccountPanel>
  </AdminPage>
</template>

<style scoped>
form { display: grid; gap: .5rem; }
fieldset { margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
.wrong { font-weight: 500; color: var(--alerte); }
.wrong:empty { display: none; }
.none { padding: 1rem 0 1.5rem; }
.acts { display: grid; justify-items: start; gap: .75rem; margin-top: .75rem; }
</style>
