<script setup lang="ts">
import type { Guest } from '~/composables/useCall'

/** Une personne : son image, ou son initiale. Son prénom, son micro et sa main sont toujours écrits, jamais seulement une couleur. */
const { person, small = false } = defineProps<{ person: Guest, small?: boolean }>()
const { t } = useI18n()
const name = computed(() => person.isMe ? t('room.live.me') : person.name)
</script>

<template>
  <div
    class="tile"
    :class="{ small, speaks: person.isSpeaking && person.isMicOn, off: !person.camera, me: person.isMe }"
    :data-person="person.isMe ? 'me' : person.name"
  >
    <CallTrack
      v-if="person.camera"
      :track="person.camera"
      :mirror="person.isMe"
    />
    <span
      v-else-if="!(small && person.isMe)"
      class="av"
      aria-hidden="true"
    >{{ name.charAt(0).toUpperCase() }}</span>
    <p>
      <span>{{ name }}<template v-if="person.isDoula && !person.isMe && !small">, {{ t('room.live.doula').toLowerCase() }}</template></span>
      <span
        v-if="!person.camera"
        class="state"
      >{{ t('room.live.cameraOff') }}</span>
      <span
        v-if="!person.isMicOn"
        class="icon icon-mic-off"
        role="img"
        :aria-label="t('room.live.micOff')"
      />
      <span
        v-if="person.hasHand"
        class="hand"
      ><span
        class="icon icon-hand"
        aria-hidden="true"
      />{{ t('room.live.handUp') }}</span>
    </p>
  </div>
</template>

<style scoped>
.tile { position: relative; display: grid; place-items: center; min-width: 0; min-height: 0; overflow: hidden; border-radius: 24px; background: var(--abricot); color: #3a2e4a; }
.tile:nth-child(3n + 2) { background: var(--brume); }
.tile:nth-child(3n) { background: var(--sauge); }
.speaks { outline: 3px solid #fff; outline-offset: -3px; }
.av { width: min(9.375rem, 45%); height: auto; aspect-ratio: 1; font-size: clamp(1.5rem, 9cqw, 3.375rem); background: #fff; color: #3a2e4a; }
p { position: absolute; left: .625rem; bottom: .625rem; display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .5rem; max-width: calc(100% - 1.25rem); padding: .25rem .625rem; border-radius: 10px; background: rgb(43 33 56 / .82); color: #fff; font-size: .9375rem; font-weight: 600; line-height: 1.35; overflow-wrap: anywhere; }
.state { font-size: .8125rem; font-weight: 500; }
.icon { width: 1.125rem; height: 1.125rem; }
.hand { display: inline-flex; align-items: center; gap: .25rem; font-size: .8125rem; }
.tile.small { border-radius: 16px; border: 3px solid #fff; background: #3a2e4a; }
@media (max-width: 47.99rem) { .big p { top: .625rem; bottom: auto; } }
.small p { left: .25rem; bottom: .25rem; max-width: calc(100% - .5rem); padding: .125rem .375rem; border-radius: 8px; font-size: .8125rem; }
@media (max-width: 23.99rem) {
  .tile:not(.big) p { left: .375rem; bottom: .375rem; max-width: calc(100% - .75rem); padding: .125rem .5rem; font-size: .8125rem; }
  /* L'initiale le montre déjà : ces mots restent pour les lecteurs d'écran */
  .av + p .state { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}
</style>
