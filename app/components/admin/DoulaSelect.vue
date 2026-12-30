<script setup lang="ts">
/** Choisir une doula. Celle qui est occupée à la même heure reste visible, mais ne peut pas être choisie. */
defineProps<{ label: string, /** Message d'erreur à lire avec la liste. */ wrong?: boolean, options: { id: string, firstName: string, twin?: string, fit?: 'free' | 'outside' | 'busy', clashes?: number }[], none?: string }>()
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
      :aria-invalid="wrong || undefined"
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
        {{ option.fit && option.fit !== 'free' ? t(`admin.fit.${option.fit}`, { name: getDoulaName(option) }) : option.clashes ? t('admin.fit.clashes', { name: getDoulaName(option), n: option.clashes }, option.clashes) : getDoulaName(option) }}
      </option>
    </select>
  </div>
</template>
