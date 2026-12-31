<script setup lang="ts">
import type { RoomView } from '~/composables/useRoomPage'

/** La doula demande à enregistrer le son. Elle ne commence rien : la mère répond. */
const { id, recording } = defineProps<{ id: string, recording: NonNullable<RoomView['recording']> }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const { pending, problem, send } = useAuthRequest()
const TEXTS: Partial<Record<string, string>> = { 'recording-alone': 'alone', 'recording-down': 'down', 'recording-off': 'off', 'recording-refused': 'refused' }
async function ask() {
  await send('/api/doula/room/recording', { id, action: 'ask' })
  emit('changed')
}
</script>

<template>
  <section aria-labelledby="ask-title">
    <h2 id="ask-title">
      {{ t('room.recording.ask.title') }}
    </h2>
    <template v-if="recording.state === 'idle'">
      <p>{{ t('room.recording.ask.text') }}</p>
      <button
        class="btn line"
        type="button"
        :aria-disabled="pending"
        @click="ask"
      >
        {{ t('room.recording.ask.action') }}
      </button>
    </template>
    <p role="status">
      {{ recording.state === 'idle' ? problem ? t(`room.recording.ask.${TEXTS[problem] ?? 'failed'}`) : '' : t(`room.recording.ask.${recording.state}`) }}
    </p>
  </section>
</template>

<style scoped>
section { display: grid; justify-items: start; gap: .5rem; padding-top: 1rem; border-top: 1px solid var(--trait); }
</style>
