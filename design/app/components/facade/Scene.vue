<script setup lang="ts">
import { DEBUTS, SCENES } from '~~/design/app/facade3d/decoupage'

/** Une scène du récit : son image fixe, puis ses textes, qui se relaient au même endroit de la page. */
const { numero, titre = 'h2' } = defineProps<{ numero: number, titre?: 'h1' | 'h2' }>()
defineSlots<{ suite?: () => unknown }>()

const { t } = useI18n()
const scene = SCENES[numero - 1]!
const debut = DEBUTS[numero - 1]!
const premiere = SCENES[numero - 2]?.bloc !== scene.bloc
</script>

<template>
  <section
    class="recit-scene"
    :class="[`scene-${scene.id}`, { premiere }]"
    :style="{ '--duree': scene.duree }"
  >
    <picture>
      <source
        media="(max-aspect-ratio: 19/20)"
        :srcset="`/facade/images/scene-${numero}-haut.webp`"
        width="900"
        height="1600"
      >
      <img
        :src="`/facade/images/scene-${numero}-large.webp`"
        width="1600"
        height="1000"
        alt=""
        :loading="numero > 1 ? 'lazy' : 'eager'"
        :fetchpriority="numero > 1 ? undefined : 'high'"
      >
    </picture>
    <div class="cadre">
      <div
        v-for="([arrive, repart], i) in scene.temps"
        :key="i"
        class="temps"
        :class="`temps-${i + 1}`"
        :data-debut="debut + arrive"
        :data-fin="debut + repart"
        :data-present="arrive < 0 ? '' : undefined"
      >
        <component
          :is="i ? 'p' : titre"
          class="recit-titre"
        >
          <template v-if="numero === 1">
            <span>{{ t('design.recit.nuit.1') }}</span> <span>{{ t('design.recit.nuit.2') }}</span> <span>{{ t('design.recit.nuit.3') }}</span>
          </template>
          <template v-else>
            {{ t(`design.recit.${scene.id}.${i + 1}`) }}
          </template>
        </component>
        <p
          v-if="scene.id === 'autres' || scene.id === 'aube' || scene.id === 'matin'"
          class="recit-suite"
        >
          {{ t(`design.recit.${scene.id}.2`) }}
        </p>
        <p
          v-if="scene.id === 'reponse' && i"
          class="recit-note"
        >
          {{ t('design.recit.reponse.note') }}
        </p>
        <slot name="suite" />
      </div>
    </div>
  </section>
</template>

<style scoped>
/* Par défaut (sans JavaScript, ou en version calme) : une image, et ses textes posés dessus. */
.recit-scene { position: relative; display: grid; min-height: 100svh; overflow: clip; }
.recit-scene > * { grid-area: 1 / 1; min-width: 0; }
picture { position: relative; z-index: 0; height: 100svh; overflow: clip; }
picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cadre { position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: end; align-items: start; gap: .5rem; height: 100svh; padding: 5.5rem 1.25rem 1.5rem; }
.temps { --fond-texte: var(--craie); max-width: 34rem; padding: .875rem 1.125rem; background: var(--fond-texte); }
.recit-titre { font-family: var(--titre); font-weight: 600; font-size: 1.5rem; letter-spacing: -.02em; line-height: 1.1; text-wrap: balance; }
.recit-titre span { display: block; }
.recit-suite { margin-top: .75rem; font-size: 1.125rem; font-weight: 500; }
.recit-note { margin-top: .75rem; font-size: 1rem; }

/* L'ouverture : dans le ciel, sans fond, avant comme après l'arrivée de la 3D. */
.scene-nuit .cadre { justify-content: start; }
.scene-nuit .temps { max-width: 30rem; padding: 0; background: none; }
.scene-nuit .recit-titre { font-size: clamp(2.375rem, 1.2rem + 4.4vw, 5rem); line-height: 1.02; }

@media (min-aspect-ratio: 19/20) {
  .cadre { padding: 6rem 3rem 3rem; }
  .scene-nuit .cadre { justify-content: center; padding-bottom: 5rem; }
}

@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  /* Chaque scène dure un écran de plus et recouvre la fin de la précédente : aucun temps mort. */
  .recit-scene { height: calc((var(--duree) + 1) * 100svh); overflow: visible; pointer-events: none; }
  .recit-scene:not(.premiere) { margin-top: -100svh; }
  picture, .cadre { position: sticky; top: 0; }
  .cadre :deep(a) { pointer-events: auto; }
  .en-scene picture { visibility: hidden; }
  .en-scene .cadre { display: grid; grid-template: 100% / 100%; place-content: stretch; }
  .en-scene .temps { grid-area: 1 / 1; align-self: start; justify-self: start; max-width: 100%; }
  .en-scene .scene-nuit .temps { padding: 0; }
  .en-scene .recit-titre { font-size: clamp(1.75rem, 1.2rem + 2.2vw, 3rem); max-width: 12em; }
  .en-scene .scene-nuit .temps { max-width: 30rem; }
  /* La question reste seule, en grand, à même le mur. */
  .en-scene .scene-chambre .temps-3 { padding: 0; background: none; }
  .en-scene .scene-chambre .temps-3 .recit-titre { font-size: clamp(3.5rem, 8vw, 8rem); }
  .en-scene .scene-nuit .recit-titre { font-size: clamp(2.375rem, 1.2rem + 4.4vw, 5rem); max-width: none; }
}
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-aspect-ratio: 19/20) {
  .en-scene .temps { align-self: end; max-width: 40rem; padding: 1.5rem 2rem 1.625rem; }
  .en-scene .scene-nuit .temps { align-self: center; }
  /* Les textes changent de place avec le regard, là où le décor est calme. */
  .en-scene .scene-rideau .temps-2 { align-self: center; }
  .en-scene .scene-chambre .temps { align-self: start; }
  .en-scene .scene-chambre .temps-3 { align-self: center; }
  .en-scene .scene-reponse .temps { align-self: center; }
  .en-scene .scene-matin .temps { align-self: center; }
}
</style>
