<script setup lang="ts">
import { firstNameSchema } from '#shared/utils/calls'

const emit = defineEmits<{ done: [], cancel: [] }>()
const { t } = useI18n()
const { pending, problem, minutes, send } = useAuthRequest()
const errors = reactive({ firstName: '', email: '' })
const firstName = useTemplateRef('firstName'), email = useTemplateRef('email')
async function submit() {
  const values = { firstName: firstName.value!.read(), email: email.value!.read() }
  errors.firstName = firstNameSchema.safeParse(values.firstName).success ? '' : t('site.booking.firstNameError')
  errors.email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) ? '' : t('auth.email.invalid')
  if (errors.firstName) return firstName.value!.focus()
  if (errors.email) return email.value!.focus()
  if (await send('/api/admin/doulas/invite', values)) return emit('done')
  if (problem.value === 'known') {
    errors.email = t('admin.problem.known')
    problem.value = null
    email.value!.focus()
  }
}
</script>

<template>
  <form
    novalidate
    @submit.prevent="submit"
  >
    <p>{{ t('admin.doulas.inviteText') }}</p>
    <FormField
      ref="firstName"
      name="firstName"
      kind="text"
      required
      :label="t('admin.doulas.firstName')"
      :error="errors.firstName"
      @input="errors.firstName = ''"
    />
    <FormField
      ref="email"
      name="email"
      kind="email"
      autocomplete="off"
      required
      :label="t('admin.doulas.email')"
      :error="errors.email"
      @input="errors.email = ''"
    />
    <AdminNotice
      :problem="problem"
      :minutes="minutes"
    />
    <AccountActions
      :label="t('admin.doulas.inviteSubmit')"
      :pending="pending"
      @cancel="emit('cancel')"
    />
  </form>
</template>

<style scoped>
form > p:first-child { margin-bottom: 1rem; }
</style>
