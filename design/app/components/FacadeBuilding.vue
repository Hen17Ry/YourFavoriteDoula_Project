<script setup lang="ts">
// Fenêtre allumée : colonne 0, étage 1. Son centre sert de point de zoom dans facade/index.vue.
const windows = [0, 1, 2, 3].flatMap(row => [0, 1, 2, 3, 4].map(col => ({
  key: `${row}-${col}`,
  x: 105 + col * 150,
  y: 210 + row * 165,
  lit: row === 1 && col === 0,
  closed: [2, 4, 8, 11, 15, 18].includes(row * 5 + col),
})))
</script>

<template>
  <svg
    viewBox="0 0 900 1000"
    preserveAspectRatio="xMidYMax meet"
    aria-hidden="true"
  >
    <path
      d="M95 170 L150 50 H750 L805 170 Z"
      fill="#16383a"
    />
    <path
      d="M190 50 V10 H240 V50 M640 50 V20 H700 V50"
      fill="#16383a"
    />
    <g
      v-for="x in [215, 415, 615]"
      :key="x"
    >
      <path
        :d="`M${x} 160 V95 L${x + 35} 72 L${x + 70} 95 V160 Z`"
        fill="#24504c"
      />
      <rect
        :x="x + 14"
        y="102"
        width="42"
        height="58"
        fill="#0f2927"
      />
    </g>
    <rect
      x="60"
      y="180"
      width="780"
      height="820"
      fill="#1c4340"
    />
    <rect
      x="42"
      y="166"
      width="816"
      height="18"
      fill="#2c5c56"
    />
    <g
      v-for="y in [360, 525, 690, 855]"
      :key="y"
      fill="#2c5c56"
    >
      <rect
        x="60"
        :y="y"
        width="780"
        height="7"
      />
    </g>
    <g
      v-for="w in windows"
      :key="w.key"
      :transform="`translate(${w.x} ${w.y})`"
    >
      <rect
        x="-7"
        y="-7"
        width="104"
        height="147"
        fill="#2c5c56"
      />
      <rect
        width="90"
        height="133"
        :fill="w.lit ? '#f8df94' : '#0f2927'"
      />
      <template v-if="w.lit">
        <!-- Rideaux, lampe, puis la mère assise et son bébé -->
        <path
          d="M0 0 H22 C22 50 12 90 14 133 H0 Z M90 0 H68 C68 50 78 90 76 133 H90 Z"
          fill="#fdf3cf"
        />
        <path
          d="M63 133 V74 M55 74 H71 L67 58 H59 Z"
          fill="#d99a3a"
          stroke="#d99a3a"
          stroke-width="1.6"
        />
        <path
          d="M18 133 V103 C18 88 28 82 38 82 C50 82 57 90 57 104 V133 Z"
          fill="#14544c"
        />
        <circle
          cx="40"
          cy="69"
          r="10.5"
          fill="#c98561"
        />
        <path
          d="M29.500 70 C27 56 36 53 43 56 C51 58 52 65 50 68 C44 64 38 63 35 66 C34 70 33 73 31 75 Z"
          fill="#12302e"
        />
        <ellipse
          cx="38"
          cy="107"
          rx="15"
          ry="8.500"
          transform="rotate(-14 38 107)"
          fill="#fdf3cf"
        />
        <circle
          cx="50"
          cy="101"
          r="6"
          fill="#c98561"
        />
        <path
          d="M22 106 C24 119 40 121 52 113"
          fill="none"
          stroke="#1f6b61"
          stroke-width="7"
          stroke-linecap="round"
        />
      </template>
      <g
        v-else-if="w.closed"
        fill="#24504c"
      >
        <path d="M0 0 H43 V133 H0 Z M47 0 H90 V133 H47 Z" />
        <path
          v-for="n in 9"
          :key="n"
          :d="`M6 ${n * 13.3} H37 M53 ${n * 13.3} H84`"
          stroke="#16383a"
          stroke-width="2"
        />
      </g>
      <path
        v-if="!w.closed"
        :d="w.lit ? 'M0 30 H90' : 'M45 0 V133 M0 42 H90'"
        :stroke="w.lit ? '#a8772b' : '#2c5c56'"
        stroke-width="4"
      />
      <path
        d="M-12 140 H102 M-8 112 H98 M2 112 V140 M16 112 V140 M30 112 V140 M44 112 V140 M58 112 V140 M72 112 V140 M86 112 V140"
        stroke="#0b1f1e"
        stroke-width="2.500"
        fill="none"
      />
    </g>
    <path
      d="M395 1000 V905 C395 870 505 870 505 905 V1000 Z"
      fill="#0f2927"
    />
    <path
      d="M450 880 V1000"
      stroke="#2c5c56"
      stroke-width="4"
    />
  </svg>
</template>
