<script setup lang="ts">
/**
 * Son chemin : aujourd'hui, la naissance, les trois mois. Sans date, seulement le paysage. Jamais un pourcentage, jamais un retard.
 * `at` : 0 au départ, 0,5 à la naissance, 1 aux trois mois.
 */
const { at = null } = defineProps<{ at?: number | null }>()
const { t } = useI18n()
const id = useId()
/** Courbe de Bézier du dessin : départ, deux poignées, arrivée. */
const CURVE = [[34, 268], [90, 120], [330, 60], [506, 206]] as const
const onCurve = (s: number) => [0, 1].map(axis => (1 - s) ** 3 * CURVE[0][axis]! + 3 * (1 - s) ** 2 * s * CURVE[1][axis]! + 3 * (1 - s) * s ** 2 * CURVE[2][axis]! + s ** 3 * CURVE[3][axis]!) as [number, number]
/** Aujourd'hui garde sa place entre les autres noms : trop près, ils se couvriraient. */
const here = computed(() => at === null ? null : onCurve(at < 0.5 ? 0.12 + at * 0.76 : 0.72 + (at - 0.5) * 0.34))
const birth = onCurve(0.655), end = onCurve(1)
const sun = computed(() => here.value ?? onCurve(0.4))
</script>

<template>
  <svg
    viewBox="-560 0 1120 330"
    preserveAspectRatio="xMaxYMax slice"
    :role="here ? 'img' : undefined"
    :aria-labelledby="here ? id : undefined"
    :aria-hidden="here ? undefined : 'true'"
  >
    <title
      v-if="here"
      :id="id"
    >{{ t('mother.path.label') }}</title>
    <g :transform="`translate(${sun[0]} ${sun[1] + 14})`">
      <circle
        class="far"
        r="150"
      /><circle
        class="near"
        r="98"
      /><circle
        class="sun"
        r="50"
      />
    </g>
    <path
      class="hill"
      d="M-560 312C-380 330-170 316 0 262C110 205 190 214 290 238s190 6 270-42v134H-560z"
    />
    <path
      class="front"
      d="M-560 326C-360 336-150 340 0 300c120-36 230-24 330-10s170-6 230-34v74H-560z"
    />
    <template v-if="here">
      <path
        class="way"
        d="M34 268C90 120 330 60 506 206"
      />
      <g class="stops">
        <circle
          :cx="birth[0]"
          :cy="birth[1]"
          r="7"
        /><circle
          :cx="end[0]"
          :cy="end[1]"
          r="7"
        /><circle
          :cx="here[0]"
          :cy="here[1]"
          r="11"
        />
      </g>
      <circle
        class="sun"
        :cx="here[0]"
        :cy="here[1]"
        r="5"
      />
      <g class="names">
        <text
          class="now"
          :x="here[0]"
          :y="here[1] - 26"
        >{{ t('mother.path.today') }}</text>
        <text
          :x="birth[0] + (at! < .5 ? 26 : 0)"
          :y="birth[1] + (at! < .5 ? -16 : 34)"
        >{{ t('mother.path.birth') }}</text>
        <text
          :x="end[0]"
          :y="end[1] + 30"
        >{{ t('mother.path.end') }}</text>
      </g>
    </template>
  </svg>
</template>

<style scoped>
svg { display: block; }
.far { fill: var(--halo-loin, #fadcd3); } .near { fill: var(--halo, #fbe3ce); } .sun { fill: var(--soleil, #fbebbe); }
.hill { fill: var(--colline, #f4b4c3); } .front { fill: var(--rose); }
.way { fill: none; stroke: var(--encre); stroke-width: 3; stroke-dasharray: 2 9; stroke-linecap: round; }
.stops { fill: var(--encre); }
.names { fill: var(--encre); font-size: 16px; text-anchor: middle; }
.now { font-weight: 600; }
@media (max-width: 47.99rem) { .names { font-size: 21px; } }
</style>
