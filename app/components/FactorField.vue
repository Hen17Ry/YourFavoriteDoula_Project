<script setup lang="ts">
/** Un code à 6 chiffres ou, au choix, un code de secours. */
const { onlyCode = false } = defineProps<{ onlyCode?: boolean }>()
const { t } = useI18n()
const field = useTemplateRef('field')
const recovery = ref(false)
const error = ref('')

async function toggle() {
  recovery.value = !recovery.value
  error.value = ''
  await nextTick()
  field.value?.focus()
}

defineExpose({
  /** Null si le code est incomplet : l'erreur est déjà affichée. */
  read(): { code: string } | { recoveryCode: string } | null {
    const value = field.value!.read()
    if (recovery.value ? value.length >= 12 : value.length === 6) return recovery.value ? { recoveryCode: value } : { code: value }
    error.value = t(recovery.value ? 'auth.verify.recoveryWrong' : onlyCode ? 'auth.code.incomplete' : 'auth.verify.incomplete')
    field.value?.focus()
    return null
  },
  refuse(message = t(recovery.value ? 'auth.verify.recoveryWrong' : 'auth.verify.wrong')) {
    error.value = message
    if (!recovery.value) field.value?.clear()
    field.value?.focus()
  },
  focus: () => field.value?.focus(),
})
</script>

<template>
  <div>
    <FormField
      :key="String(recovery)"
      ref="field"
      :name="recovery ? 'recovery' : 'code'"
      :kind="recovery ? 'text' : 'code'"
      :label="t(recovery ? 'auth.verify.recoveryLabel' : onlyCode ? 'auth.code.label' : 'auth.verify.label')"
      :error="error"
      required
      @input="error = ''"
    />
    <button
      v-if="!onlyCode"
      class="lien"
      type="button"
      @click="toggle"
    >
      {{ t(recovery ? 'auth.verify.useApp' : 'auth.verify.useRecovery') }}
    </button>
  </div>
</template>
