<script setup lang="ts">
// Une seule forme, une tête et un corps qui enveloppe, en trois tailles :
// le bébé, la mère qui le tient, et celle qui tiendra la mère.
const body = 'M520 372 C700 372 800 500 780 640 C756 800 600 872 446 850 C290 828 176 726 168 596 C164 540 236 526 256 580 C286 664 368 706 456 704 C556 702 620 640 606 566 C594 506 540 486 484 476 C420 464 440 372 520 372 Z'
</script>

<template>
  <svg
    viewBox="0 0 960 960"
    aria-hidden="true"
  >
    <g class="support">
      <g transform="translate(-206 -300) scale(1.42)">
        <path :d="body" />
        <circle
          cx="392"
          cy="306"
          r="92"
        />
      </g>
    </g>
    <g class="mother">
      <path :d="body" />
      <circle
        cx="392"
        cy="306"
        r="92"
      />
    </g>
    <g
      class="baby"
      transform="translate(262 392) scale(.4)"
    >
      <path :d="body" />
      <circle
        cx="330"
        cy="316"
        r="128"
      />
    </g>
  </svg>
</template>

<style scoped>
.support { fill: var(--forme-3, #e6d3e8); }
.mother { fill: var(--forme-2, #f7c598); }
.baby { fill: var(--forme-1, #f9e9b4); }
</style>
