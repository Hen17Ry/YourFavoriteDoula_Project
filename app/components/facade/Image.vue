<script setup lang="ts">
/** Image préparée dans Blender, chargée à l'approche. `haut` : un cadrage propre à l'écran vertical. */
defineProps<{ nom: string, largeur: number, hauteur: number, alt?: string, haut?: [number, number] }>()
</script>

<template>
  <picture>
    <source
      v-if="haut"
      media="(max-width: 63.99rem)"
      :srcset="`/facade/images/${nom}-haut.webp`"
      :width="haut[0]"
      :height="haut[1]"
    >
    <img
      :src="`/facade/images/${nom}.webp`"
      :width="largeur"
      :height="hauteur"
      :alt="alt ?? ''"
      loading="lazy"
      decoding="async"
    >
  </picture>
</template>

<style scoped>
picture { display: contents; }
img { display: block; max-width: 100%; height: auto; background: var(--brume); }
</style>
