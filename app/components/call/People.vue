<script setup lang="ts">
import type { Guest } from '~/composables/useCall'

/** La doula voit qui est là. Elle coupe un micro ou fait sortir quelqu'un. Il n'y a rien pour allumer un micro ou une caméra. */
const { id, people, out } = defineProps<{ id: string, people: Guest[], out: { identity: string, firstName: string }[] }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const sure = ref<string | null>(null), failed = ref(false)
const { pending, send } = useAuthRequest()
async function act(identity: string, action: 'mute' | 'remove' | 'readmit') {
  failed.value = !await send('/api/doula/room/guest', { id, identity, action })
  if (failed.value) return
  sure.value = null
  if (action !== 'mute') emit('changed')
}
const about = (action: string, name: string) => t('room.people.about', { action: t(`room.people.${action}`), name })
</script>

<template>
  <section aria-labelledby="people-title">
    <h2 id="people-title">
      {{ t('room.people.title') }}
    </h2>
    <p class="s">
      {{ t('room.people.muteText') }}
    </p>
    <p
      class="error"
      role="alert"
    >
      {{ failed ? t('room.people.failed') : '' }}
    </p>
    <ul>
      <li
        v-for="person in people.filter(({ isMe }) => !isMe)"
        :key="person.identity"
      >
        <strong>{{ person.name }}</strong>
        <span
          v-if="person.hasHand"
          class="tag teinte-beurre"
        >{{ t('room.live.handUp') }}</span>
        <template v-if="sure === person.identity">
          <p>{{ t('room.people.removeText', { name: person.name }) }}</p>
          <div class="actions">
            <button
              class="btn small danger"
              type="button"
              :aria-disabled="pending"
              @click="act(person.identity, 'remove')"
            >
              {{ t('room.people.removeSure') }}
            </button>
            <button
              class="lien"
              type="button"
              @click="sure = null"
            >
              {{ t('room.people.keep') }}
            </button>
          </div>
        </template>
        <div
          v-else
          class="actions"
        >
          <button
            v-if="person.isMicOn"
            class="lien"
            type="button"
            :aria-label="about('mute', person.name)"
            @click="act(person.identity, 'mute')"
          >
            {{ t('room.people.mute') }}
          </button>
          <span
            v-else
            class="s"
          >{{ t('room.live.micOff') }}</span>
          <button
            class="lien danger"
            type="button"
            :aria-label="about('remove', person.name)"
            @click="sure = person.identity"
          >
            {{ t('room.people.remove') }}
          </button>
        </div>
      </li>
    </ul>
    <template v-if="out.length">
      <h3>{{ t('room.people.out') }}</h3>
      <ul>
        <li
          v-for="person in out"
          :key="person.identity"
        >
          <strong>{{ person.firstName }}</strong>
          <button
            class="lien"
            type="button"
            :aria-label="about('readmit', person.firstName)"
            @click="act(person.identity, 'readmit')"
          >
            {{ t('room.people.readmit') }}
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
section { display: grid; align-content: start; gap: .625rem; }
li { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .75rem; padding: .5rem 0; border-top: 1px solid var(--trait); }
li:first-child { border-top: 0; }
li > p, .actions { flex-basis: 100%; }
.error { font-weight: 500; color: var(--alerte); }
.error:empty { display: none; }
</style>
