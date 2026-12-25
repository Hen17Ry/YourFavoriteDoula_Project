<script setup lang="ts">
/** Choisir une doula. Celle qui est occupée à la même heure reste visible, mais ne peut pas être choisie. */
defineProps<{ label: string, options: { id: string, firstName: string, fit?: 'free' | 'outside' | 'busy' }[], none?: string }>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const id = useId()
</script>

<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <select
      :id="id"
      v-model="model"
    >
      <option value="">
        {{ none ?? t('admin.pick') }}
      </option>
      <option
        v-for="option in options"
        :key="option.id"
        :value="option.id"
        :disabled="option.fit === 'busy'"
      >
        {{ option.fit && option.fit !== 'free' ? t(`admin.fit.${option.fit}`, { name: option.firstName }) : option.firstName }}
      </option>
    </select>
  </div>
</template>
