<script setup lang="ts">
import { ROOMS } from '#shared/utils/program'
import type { ModuleSlug } from '#shared/utils/program'

/** Le paysage d'une étape, à sa couleur. Fermée, le soleil n'est pas encore levé. */
defineProps<{ slug: ModuleSlug, closed?: boolean }>()
</script>

<template>
  <span
    class="scene"
    :class="{ closed }"
    :style="{ '--teinte': `var(--${ROOMS[slug].tint})` }"
    aria-hidden="true"
  >
    <svg
      viewBox="0 0 640 320"
      preserveAspectRatio="xMidYMax slice"
    >
      <g :transform="closed ? 'translate(0 78)' : undefined"><circle
        class="far"
        cx="320"
        cy="250"
        r="230"
      /><circle
        class="sun"
        cx="320"
        cy="250"
        r="140"
      /></g>
      <path
        class="front"
        d="M0 262c150-50 260-20 360 0s200 0 280-30v88H0z"
      />
    </svg>
    <slot />
  </span>
</template>

<style scoped>
.scene { position: relative; display: grid; place-items: center; overflow: hidden; aspect-ratio: 2; border-radius: 24px; background: var(--teinte); }
svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.far { fill: var(--craie); opacity: .38; } .sun { fill: var(--soleil, #fbebbe); } .front { fill: var(--rose); }
.closed .sun { opacity: .7; } .closed .front { fill: var(--rose-clair); }
</style>
