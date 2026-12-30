<script setup lang="ts">
/** Une ligne de liste : une icône ou une initiale, un titre, une précision, puis une flèche si elle mène quelque part. */
const { to, tint = 'lilas' } = defineProps<{ title: string, text?: string | null, to?: string, href?: string, icon?: string, initial?: string, tint?: 'rose' | 'lilas' | 'brume' | 'abricot' | 'beurre' | 'sauge' }>()
const link = resolveComponent('NuxtLink')
</script>

<template>
  <component
    :is="href ? 'a' : to ? link : 'div'"
    class="row"
    :class="{ act: $slots.action }"
    :to="to"
    :href="href"
  >
    <span
      v-if="icon"
      class="pic"
      :class="`teinte-${tint}`"
      aria-hidden="true"
    ><span
      class="icon"
      :class="`icon-${icon}`"
    /></span>
    <span
      v-else-if="initial"
      class="av"
      :class="`teinte-${tint}`"
      aria-hidden="true"
    >{{ initial.charAt(0).toUpperCase() }}</span>
    <div class="body">
      <h3>{{ title }}<slot name="tag" /></h3>
      <p
        v-if="text"
        class="s"
      >
        {{ text }}
      </p>
      <slot />
    </div>
    <slot name="action" />
    <span
      v-if="to || href"
      class="icon icon-next"
      aria-hidden="true"
    />
  </component>
</template>

<style scoped>
h3 :slotted(.tag) { margin-left: .5rem; vertical-align: .0625rem; }
</style>
