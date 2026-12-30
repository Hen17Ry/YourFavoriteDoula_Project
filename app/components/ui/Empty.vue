<script setup lang="ts">
/** Écran vide : ce qui viendra ici, puis la première chose à faire. Jamais une excuse. */
defineProps<{ title: string, text?: string, to?: string, action?: string, icon?: string }>()
</script>

<template>
  <div class="empty">
    <span
      v-if="icon"
      class="pic teinte-brume"
      aria-hidden="true"
    ><span
      class="icon"
      :class="`icon-${icon}`"
    /></span>
    <h2>{{ title }}</h2>
    <p v-if="text">
      {{ text }}
    </p>
    <slot />
    <NuxtLink
      v-if="to && action"
      class="btn"
      :to="to"
    >{{ action }}</NuxtLink>
  </div>
</template>

<style scoped>
.empty { display: grid; justify-items: start; gap: .5rem; padding: 1.5rem 0; }
.pic { margin-bottom: .25rem; }
p { max-width: 34em; color: var(--gris); }
.btn { margin-top: .75rem; }
</style>
