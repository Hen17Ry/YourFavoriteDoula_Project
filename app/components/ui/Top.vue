<script setup lang="ts">
/** Haut d'un écran : où je suis, puis une action au plus. `back` : retour à la liste. */
defineProps<{ title: string, text?: string | null, back?: { to: string, label: string } }>()
const heading = useTemplateRef<HTMLElement>('heading')
defineExpose({ focus: () => heading.value?.focus() })
</script>

<template>
  <NuxtLink
    v-if="back"
    class="back"
    :to="back.to"
  ><span
    class="icon icon-back"
    aria-hidden="true"
  />{{ back.label }}</NuxtLink>
  <div class="top">
    <div>
      <h1
        ref="heading"
        tabindex="-1"
      >
        {{ title }}<slot name="tag" />
      </h1>
      <p v-if="text">
        {{ text }}
      </p>
      <slot />
    </div>
    <div
      v-if="$slots.action"
      class="actions"
    >
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
.back { display: inline-flex; align-items: center; gap: .5rem; margin-bottom: .5rem; color: var(--gris); font-weight: 500; text-decoration: none; }
.back:hover { color: var(--encre); text-decoration: underline; text-underline-offset: 3px; }
.back .icon { width: 1.125rem; height: 1.125rem; }
.top { display: grid; gap: 1rem 1.25rem; margin-bottom: 1.625rem; }
.top > div { min-width: 0; }
h1 { outline: none; }
p { margin-top: .375rem; color: var(--gris); }
@media (min-width: 48rem) { .top { grid-template-columns: minmax(0, 1fr) auto; align-items: start; } }
/* Un titre long garde sa ligne : les boutons passent dessous plutôt que de l'écraser. */
@media (min-width: 48rem) and (max-width: 63.99rem) { .top:has(.btn + .btn, .btn ~ .btn) { grid-template-columns: minmax(0, 1fr); } }
</style>
