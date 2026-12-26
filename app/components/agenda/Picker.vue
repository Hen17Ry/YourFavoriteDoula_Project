<script setup lang="ts">
import { formatMoment } from '#shared/utils/zones'

/** Choisir une heure libre, pour réserver ou pour déplacer. Une heure prise entre-temps : la liste se met à jour, rien n'est perdu. */
const { side, id = '', zone: home } = defineProps<{ side: 'mother' | 'doula', id?: string, zone: string }>()
const emit = defineEmits<{ done: [], stale: [], cancel: [] }>()
const { t, te } = useI18n()
const { pending, problem, minutes, send } = useAuthRequest()
const slots = ref<string[] | null>(null), failed = ref(false)
const slot = ref(''), zone = ref(home), pickError = ref('')
const picker = useTemplateRef('picker')
const base = `/api/${side}/agenda`
const refusal = computed(() => [side === 'doula' ? 'doula.agenda.refused' : '', 'agenda.refused'].filter(Boolean).map(key => `${key}.${problem.value}`).find(key => te(key)))

async function load() {
  failed.value = false
  try {
    slots.value = (await $fetch<{ slots: string[] }>(`${base}/slots`, { query: id ? { id } : {}, retry: 0, timeout: 15_000 })).slots
  }
  catch {
    failed.value = true
  }
}
onMounted(load)
async function submit() {
  if (!slot.value) {
    pickError.value = t('site.booking.pick')
    return picker.value?.focus()
  }
  if (await send(`${base}/${id ? 'move' : 'book'}`, id ? { id, at: slot.value } : { at: slot.value })) return emit('done')
  if (problem.value === 'taken') {
    slot.value = ''
    await load()
    await nextTick()
    picker.value?.focus()
  }
  else if (refusal.value) emit('stale')
}
</script>

<template>
  <form
    novalidate
    @submit.prevent="submit"
  >
    <slot />
    <p
      v-if="failed"
      class="notice"
      role="alert"
    >
      {{ t('agenda.failed') }}
      <button
        class="lien"
        type="button"
        @click="load"
      >
        {{ t('agenda.retry') }}
      </button>
    </p>
    <p
      v-else-if="!slots"
      role="status"
    >
      {{ t('agenda.loading') }}
    </p>
    <p v-else-if="!slots.length">
      {{ t('agenda.noSlots') }}
    </p>
    <template v-else>
      <BookingSlotPicker
        ref="picker"
        v-model:slot="slot"
        v-model:zone="zone"
        :slots="slots"
        @update:slot="pickError = ''"
      />
      <p
        class="problem"
        role="alert"
      >
        {{ pickError }}
      </p>
    </template>
    <p
      v-if="refusal"
      class="notice"
      role="alert"
    >
      {{ t(refusal) }}
    </p>
    <AccountNotice
      v-else
      :problem="problem"
      :minutes="minutes"
    />
    <div class="end">
      <button
        v-if="slots?.length"
        class="btn"
        :aria-disabled="pending"
      >
        {{ slot ? t(id ? 'agenda.moveSubmit' : 'agenda.bookSubmit', { when: formatMoment(Date.parse(slot), zone) }) : t(id ? 'agenda.moveEmpty' : 'agenda.bookEmpty') }}
      </button>
      <button
        class="lien"
        type="button"
        @click="emit('cancel')"
      >
        {{ id ? t('call.back') : t('account.cancel') }}
      </button>
    </div>
  </form>
</template>

<style scoped>
form { display: grid; gap: 1rem; }
.notice { margin: 0; }
.problem { font-weight: 600; }
.problem:empty { display: none; }
.end { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1.75rem; }
.btn { flex: 1 1 14rem; max-width: 26rem; }
</style>
