<script setup lang="ts">
import { ROOMS } from '#shared/utils/program'
import type { ModuleSlug } from '#shared/utils/program'

/** Une pièce de l'immeuble, vue par sa fenêtre. Fermée, ses volets sont tirés : dessinés en CSS, aux couleurs de l'image. */
const { slug, closed = false } = defineProps<{ slug: ModuleSlug, closed?: boolean, eager?: boolean }>()
const room = computed(() => ROOMS[slug])
</script>

<template>
  <span
    class="room"
    :class="{ shut: closed && eager }"
    :style="{ '--volet': room.shutter }"
  >
    <span class="view">
      <img
        :src="`/facade/images/${room.image}.webp`"
        width="800"
        height="1000"
        alt=""
        :loading="eager ? 'eager' : 'lazy'"
        decoding="async"
      >
      <span
        v-if="closed"
        class="volets"
      />
    </span>
  </span>
</template>

<style scoped>
/* En grand et fermée : cadrée au-dessus du balcon, que les volets dessinés couperaient */
.shut { --vue: max(100%, 23rem) !important; }
.shut .view { top: auto; bottom: 0; translate: -50% 38.5%; }
/* La même échelle dans toutes les fenêtres : une pièce étroite montre moins de mur, jamais une fenêtre plus petite. */
.room { position: relative; display: block; overflow: clip; background: var(--rose-peche); }
.view { position: absolute; top: var(--haut, -12%); left: 50%; display: block; width: var(--vue, 100%); translate: -50%; }
img { display: block; width: 100%; height: auto; }
.volets { position: absolute; inset: 19% 25.5% 5%; background: repeating-linear-gradient(transparent 0 6%, rgb(58 46 74 / .16) 6% 6.8%) 0 0 / 100% 40%, linear-gradient(90deg, transparent 49.4%, rgb(58 46 74 / .4) 49.4% 50.6%, transparent 50.6%), var(--volet); box-shadow: inset 0 0 0 4px rgb(255 255 255 / .28); }
</style>
