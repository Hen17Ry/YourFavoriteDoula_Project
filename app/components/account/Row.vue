<script setup lang="ts">
/** Une ligne : ce qui est enregistré, et un bouton qui ouvre le détail dessous. Sans `action`, rien ne s'ouvre. */
const { name, action = '' } = defineProps<{ name: string, label?: string, value?: string, action?: string, /** L'action principale de l'écran, « Inviter » ou « Créer » : un vrai bouton. */ main?: boolean }>()
const { t } = useI18n()
const open = inject(openRowKey)!
const isOpen = computed(() => open.value === name)
const button = useTemplateRef('button')

// Après l'enregistrement, le bouton utilisé a disparu : le focus revient sur la ligne.
watch(isOpen, async (value) => {
  await nextTick()
  if (!value && document.activeElement === document.body) button.value?.focus()
})
</script>

<template>
  <div class="entry">
    <div class="line">
      <div>
        <p
          v-if="label"
          class="label"
        >
          {{ label }}
        </p>
        <p v-if="value">
          {{ value }}
        </p>
        <slot name="value" />
      </div>
      <button
        v-if="action"
        ref="button"
        :class="main && !isOpen ? 'btn small' : 'lien'"
        type="button"
        :aria-expanded="isOpen"
        :aria-label="label ? `${isOpen ? t('account.close') : action} : ${label}` : undefined"
        @click="open = isOpen ? null : name"
      >
        {{ isOpen ? t('account.close') : action }}
      </button>
    </div>
    <div
      v-if="isOpen"
      class="detail"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.entry + .entry { border-top: 1px solid var(--trait); }
.line { display: flex; justify-content: space-between; align-items: center; gap: 1rem; min-height: 3.75rem; padding: .625rem 0; }
.line > div { min-width: 0; overflow-wrap: anywhere; }
.line button { flex: none; }
.label { font-weight: 600; }
.label + p { color: var(--gris); }
.label::first-letter { text-transform: uppercase; }
.detail { margin-bottom: 1.25rem; padding: 1.25rem; background: var(--voile); border-radius: 18px; }
.detail :slotted(p + p), .detail :slotted(form) { margin-top: 1rem; }
</style>
