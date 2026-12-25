<script setup lang="ts">
/** Un état qui remplace l'écran : ce qui s'est passé, et une seule action. */
defineProps<{ title: string, text: string, action: string, to?: string }>()
defineEmits<{ action: [] }>()

const heading = useTemplateRef<HTMLElement>('heading')
// Le lecteur d'écran lit le nouveau titre, au lieu de rester sur un bouton disparu.
onMounted(() => heading.value?.focus())
</script>

<template>
  <h1
    ref="heading"
    tabindex="-1"
  >
    {{ title }}
  </h1>
  <p>{{ text }}</p>
  <NuxtLink
    v-if="to"
    class="btn"
    :to="to"
  >{{ action }}</NuxtLink>
  <button
    v-else
    class="btn"
    type="button"
    @click="$emit('action')"
  >
    {{ action }}
  </button>
</template>

<style scoped>
h1 { font-size: 2.25rem; outline: none; }
p { margin-top: .75rem; }
.btn { width: 100%; margin-top: 1.75rem; }
@media (min-width: 48rem) { h1 { font-size: 2.5rem; } }
</style>
