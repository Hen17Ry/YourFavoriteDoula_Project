<script setup lang="ts">
import text from '~~/i18n/pages/carnet.fr.json'
import { REMINDER_HOURS } from '#shared/utils/notebook'
import type { Reminder, ReminderHours } from '#shared/utils/notebook'

/** Un rappel facultatif, éteint au départ. Son texte ne dit jamais de quoi il s'agit. */
const { visit } = defineProps<{ visit: { id: string, startsAt: string | null, email: string, pushKey: string | null, reminder: Reminder | null, reminderHours: ReminderHours | null, remindedAt: string | null, reminderStopped: boolean } }>()
/** Avant d'activer, la date écrite à l'écran doit être enregistrée. */
const emit = defineEmits<{ changed: [] }>()
const t = text.visit.reminder
const { pending, problem, minutes, send } = useAuthRequest()
const isOpen = ref(false), error = ref('')
const channel = ref<Reminder>('EMAIL'), hours = ref<ReminderHours>(24)
const canPush = ref(false)
onMounted(() => canPush.value = canNotify())
const title = useTemplateRef('title')
const summary = computed(() => visit.remindedAt
  ? t.sent
  : visit.reminder ? t.on.replace('{channel}', t.channels[visit.reminder]).replace('{when}', t.hours[visit.reminderHours!]) : visit.reminderStopped ? t.stopped : t.off)
function open() {
  channel.value = visit.reminder ?? 'EMAIL'
  hours.value = visit.reminderHours ?? 24
  error.value = ''
  isOpen.value = true
}
async function finish() {
  isOpen.value = false
  emit('changed')
  await nextTick()
  title.value?.focus()
}
async function save(chosen: Reminder | null) {
  error.value = ''
  if (chosen === 'WEB_PUSH') {
    const device = await subscribeDevice(visit.pushKey!)
    if ('problem' in device) {
      error.value = t[device.problem]
      return
    }
    if (!await send('/api/mother/weekly/device', device)) {
      if (problem.value === 'invalid') error.value = t.failed
      return
    }
  }
  if (await send('/api/mother/notebook/visits/reminder', { id: visit.id, channel: chosen, hours: hours.value }, 'PUT')) return finish()
  if (problem.value === 'late' || problem.value === 'date') error.value = t[problem.value]
}
</script>

<template>
  <section>
    <h2
      ref="title"
      tabindex="-1"
    >
      {{ t.title }}
    </h2>
    <p>{{ summary }}</p>
    <p v-if="!visit.startsAt">
      {{ t.date }}
    </p>
    <template v-else-if="!isOpen">
      <button
        class="lien"
        type="button"
        @click="open"
      >
        {{ visit.reminder ? t.change : t.edit }}
      </button>
      <button
        v-if="visit.reminder && !visit.remindedAt"
        class="lien"
        type="button"
        :aria-disabled="pending"
        @click="save(null)"
      >
        {{ t.remove }}
      </button>
    </template>
    <form
      v-else
      @submit.prevent="save(channel)"
    >
      <p>{{ t.text }}</p>
      <fieldset>
        <legend>{{ t.how }}</legend>
        <label class="check"><input
          v-model="channel"
          type="radio"
          name="channel"
          value="EMAIL"
        > <span>{{ t.email.replace('{email}', visit.email) }}</span></label>
        <label
          v-if="visit.pushKey && canPush"
          class="check"
        ><input
          v-model="channel"
          type="radio"
          name="channel"
          value="WEB_PUSH"
        > <span>{{ t.push }}</span></label>
      </fieldset>
      <p v-if="visit.pushKey && !canPush">
        {{ t.pushNo }}
      </p>
      <fieldset>
        <legend>{{ t.when }}</legend>
        <label
          v-for="choice in REMINDER_HOURS"
          :key="choice"
          class="check"
        ><input
          v-model="hours"
          type="radio"
          name="hours"
          :value="choice"
        > <span class="first">{{ t.hours[choice] }}</span></label>
      </fieldset>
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
      <AccountActions
        :label="t.save"
        :pending="pending"
        @cancel="isOpen = false"
      />
    </form>
  </section>
</template>

<style scoped>
section, form { display: grid; justify-items: start; gap: .5rem; }
form { width: 100%; }
h2 { font-size: 1.375rem; }
h2:focus { outline: none; }
fieldset { margin: 0; padding: 0; border: 0; }
legend { padding: 0; font-weight: 600; }
.first { display: inline-block; }
.first::first-letter { text-transform: uppercase; }
.error { font-weight: 600; }
.error:empty { display: none; }
</style>
