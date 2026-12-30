<script setup lang="ts">
/**
 * Un champ, son étiquette et son erreur. `code` : six cases à l'œil, un seul champ pour le clavier, le
 * collage, le remplissage automatique et le lecteur d'écran.
 */
const { name, label, error = '', initial = '', kind } = defineProps<{ name: string, label: string, error?: string, initial?: string, kind: 'email' | 'code' | 'text' | 'tel' }>()
defineOptions({ inheritAttrs: false })

// Deux champs du même nom peuvent être ouverts : l'activation et la vérification demandent chacune un code.
const id = useId()
const input = useTemplateRef<HTMLInputElement>('input')
const attributes = computed(() => ({
  email: { type: 'email', autocomplete: 'email', inputmode: 'email' },
  code: { type: 'text', autocomplete: 'one-time-code', inputmode: 'numeric' },
  tel: { type: 'tel', autocomplete: 'tel', inputmode: 'tel' },
  text: { type: 'text', autocomplete: 'off', inputmode: 'text' },
} as const)[kind])

/** Un code collé avec des espaces, « 123 456 », reste bon. */
function clean() {
  if (kind === 'code' && input.value) input.value.value = input.value.value.replace(/\D/g, '').slice(0, 6)
}

// La valeur reste dans le champ, et non dans Vue : ce qui est écrit avant le chargement du script est gardé.
onMounted(() => {
  if (input.value && !input.value.value) input.value.value = initial
  clean()
})
defineExpose({
  read: () => input.value?.value.trim() ?? '',
  clear: () => {
    if (input.value) input.value.value = ''
  },
  focus: () => input.value?.focus(),
})
</script>

<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <input
      :id="id"
      ref="input"
      :name="name"
      :class="kind"
      autocapitalize="none"
      autocorrect="off"
      spellcheck="false"
      v-bind="{ ...attributes, ...$attrs }"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="`${id}-error`"
      @input="clean"
    >
    <p
      :id="`${id}-error`"
      class="error"
      role="alert"
    >
      {{ error }}
    </p>
  </div>
</template>
