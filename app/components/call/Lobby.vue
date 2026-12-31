<script setup lang="ts">
import type { Call } from '~/composables/useCall'

/** Avant d'entrer : son image, son micro, le son. L'autorisation n'est demandée qu'après un geste d'elle. */
const { call, isGroup, isOpen, opensAt } = defineProps<{ call: Call, isGroup: boolean, isOpen: boolean, opensAt: string }>()
const { t } = useI18n()
const access = call.access
const hasProblem = computed(() => access.value === 'refused' || access.value === 'missing' || access.value === 'busy')
const status = computed(() => access.value === 'asking' ? t('room.check.asking') : access.value === 'ready' ? t('room.check.ready') : '')
</script>

<template>
  <section
    class="check"
    aria-labelledby="check"
  >
    <h2 id="check">
      {{ t('room.check.title') }}
    </h2>
    <p>{{ t('room.check.text') }}</p>
    <div class="view">
      <CallTrack
        v-if="call.preview.value"
        :track="call.preview.value"
        mirror
      />
      <p v-else>
        <span
          class="icon icon-camera-off"
          aria-hidden="true"
        />{{ t('room.check.none') }}
      </p>
      <span
        v-if="call.preview.value"
        class="cache"
      >{{ t('room.check.preview') }}</span>
    </div>
    <p
      class="status"
      role="status"
    >
      {{ status }}
    </p>
    <div
      v-if="hasProblem"
      class="notice bad"
      role="alert"
    >
      <h3>{{ t(`room.check.${access}`) }}</h3>
      <p>{{ t(`room.check.${access}Text`) }}</p>
      <p>{{ isOpen ? t('room.check.anyway') : t('room.check.anywayLater', { time: opensAt }) }}</p>
    </div>
    <div
      v-if="access === 'ready' || (call.mics.value.length && access !== 'refused')"
      class="tools"
    >
      <div class="field">
        <label for="mic">{{ t('room.check.mic') }}</label>
        <select
          id="mic"
          :value="call.mic.value"
          aria-describedby="mic-help"
          @change="call.pickMic(($event.target as HTMLSelectElement).value)"
        >
          <option
            v-for="device in call.mics.value"
            :key="device.id"
            :value="device.id"
          >
            {{ device.name }}
          </option>
        </select>
        <span
          class="level"
          aria-hidden="true"
        ><span :style="{ transform: `scaleX(${call.level.value})` }" /></span>
        <p
          id="mic-help"
          class="hint"
        >
          {{ t('room.check.level') }}
        </p>
      </div>
    </div>
    <div class="actions">
      <button
        v-if="access !== 'ready'"
        class="btn line"
        type="button"
        :aria-busy="access === 'asking'"
        @click="call.askAccess(true)"
      >
        {{ t(hasProblem ? 'room.check.again' : 'room.check.try') }}
      </button>
      <button
        class="btn line"
        type="button"
        aria-describedby="sound-help"
        @click="call.playTest()"
      >
        <span
          class="icon icon-sound"
          aria-hidden="true"
        />{{ t('room.check.sound') }}
      </button>
      <span
        id="sound-help"
        class="s"
      >{{ t('room.check.soundText') }}</span>
    </div>
    <div
      v-if="isOpen"
      class="enter"
    >
      <button
        class="btn"
        type="button"
        @click="call.join(true)"
      >
        {{ t('room.enter.camera') }}
      </button>
      <button
        class="btn line"
        type="button"
        @click="call.join(false)"
      >
        {{ t('room.enter.plain') }}
      </button>
      <template v-if="isGroup">
        <p>{{ t('room.enter.muted') }}</p>
        <p>{{ t('room.enter.names') }}</p>
      </template>
    </div>
  </section>
</template>

<style scoped>
.check { display: grid; gap: .875rem; align-content: start; }
.check > * { min-width: 0; }
.view { position: relative; display: grid; place-items: center; width: 100%; max-width: 35rem; aspect-ratio: 16 / 10; overflow: hidden; border-radius: 24px; background: var(--brume); }
.view p { display: grid; justify-items: center; gap: .5rem; padding: 1rem; text-align: center; }
.view .icon { width: 2rem; height: 2rem; }
.status { min-height: 1.5rem; font-weight: 500; }
.notice { display: grid; gap: .375rem; }
.tools { max-width: 35rem; }
.level { display: block; height: .5rem; margin-top: .75rem; border-radius: 4px; background: var(--trait); overflow: hidden; }
.level span { display: block; height: 100%; background: var(--action); transform-origin: left; }
.enter { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .625rem; max-width: 35rem; padding-top: 1rem; border-top: 1px solid var(--trait); }
.enter p { grid-column: 1 / -1; }
@media (max-width: 47.99rem) { .view { aspect-ratio: 4 / 3; } }
</style>
