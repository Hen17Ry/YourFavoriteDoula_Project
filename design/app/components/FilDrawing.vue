<template>
  <svg
    viewBox="0 0 2400 700"
    aria-hidden="true"
    fill="none"
  >
    <circle
      class="moon"
      cx="392"
      cy="236"
      r="34"
    />
    <!-- Fenêtre, berceau, valise, maison, puis le fil s'arrête -->
    <path
      class="thread"
      pathLength="1000"
      d="M0 600 H110 C150 600 200 600 200 560 V170 H460 V440 H200 V305 H460 V170 H330 V440 H460 C520 440 500 600 560 600 C600 600 610 540 600 470 C596 440 640 430 650 470 L664 520 H900 L914 470 C924 430 968 440 964 470 C950 600 900 610 782 610 C664 610 620 590 612 520 H664 L690 604 V520 V606 H740 V520 H790 V610 H840 V520 H880 V600 C940 612 1010 600 1060 600 V400 H1140 V350 C1140 330 1220 330 1220 350 V400 H1300 V600 H1060 V460 H1300 V600 C1360 600 1400 600 1450 600 V370 L1600 230 L1750 370 V600 H1640 V460 H1560 V600 H1840 C1930 600 1960 470 1880 460 C1800 452 1800 570 1900 560 C2010 548 2020 420 2100 440"
    />
  </svg>
</template>

<style scoped>
.thread { stroke: var(--trait, #f3c27c); stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.moon { fill: var(--mais); }
</style>
