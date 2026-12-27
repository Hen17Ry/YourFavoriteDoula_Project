<script setup lang="ts">
/** Une image publiée depuis l'administration : trois largeurs, sa description, sa place gardée. */
const { image, sizes = '100vw', eager = false } = defineProps<{ image: { file: string, alt: string, width: number, height: number }, sizes?: string, eager?: boolean }>()
const srcset = computed(() => ([480, 960, 1600] as const).map(width => `${getImage(image.file, width)} ${width}w`).join(', '))
</script>

<template>
  <img
    :src="getImage(image.file, 960)"
    :srcset="srcset"
    :sizes="sizes"
    :width="image.width"
    :height="image.height"
    :alt="image.alt"
    :loading="eager ? 'eager' : 'lazy'"
    :fetchpriority="eager ? 'high' : undefined"
    decoding="async"
  >
</template>
