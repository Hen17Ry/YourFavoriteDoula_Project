<script setup lang="ts">
import { formatMinute } from '#shared/utils/zones'

/** Deux heures, de… à… Des listes de 15 en 15 minutes : rien à taper, aucune faute possible. */
const from = defineModel<number>('from', { required: true })
const to = defineModel<number>('to', { required: true })
const { t } = useI18n()
const id = useId()
</script>

<template>
  <div class="range">
    <div class="field">
      <label :for="`${id}-from`">{{ t('doula.hours.from') }}</label>
      <select
        :id="`${id}-from`"
        v-model="from"
      >
        <option
          v-for="minute in listMinutes(0, 1425, from)"
          :key="minute"
          :value="minute"
        >
          {{ formatMinute(minute) }}
        </option>
      </select>
    </div>
    <div class="field">
      <label :for="`${id}-to`">{{ t('doula.hours.to') }}</label>
      <select
        :id="`${id}-to`"
        v-model="to"
      >
        <option
          v-for="minute in listMinutes(15, 1440, to)"
          :key="minute"
          :value="minute"
        >
          {{ minute === 1440 ? t('doula.hours.midnight') : formatMinute(minute) }}
        </option>
      </select>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.range { display: flex; flex-wrap: wrap; align-items: end; gap: .5rem .75rem; }
.field { flex: 1 1 6.5rem; max-width: 10rem; }
</style>
