<script setup lang="ts">
import { DEBUTS, SCENES } from '~~/design/app/facade3d/decoupage'

/** Une scène du récit : son image fixe, puis ses textes, qui se relaient au même endroit de la page. */
const { numero, titre = 'h2' } = defineProps<{ numero: number, titre?: 'h1' | 'h2' }>()
defineSlots<{ suite?: () => unknown }>()

const { t } = useI18n()
const scene = SCENES[numero - 1]!
const debut = DEBUTS[numero - 1]!
/** Messages, par scène et par temps : reçu, jamais envoyé, le sien, la réponse. */
const bulles: Partial<Record<typeof scene.id, string[]>> = { chambre: ['recue', 'jamais'], message: ['envoyee'], aube: ['reponse'] }
const suites: Partial<Record<typeof scene.id, string>> = { nuit: '3', autres: 'suite' }
const premiere = SCENES[numero - 2]?.bloc !== scene.bloc
</script>

<template>
  <section
    class="recit-scene"
    :class="[`scene-${scene.id}`, { premiere }]"
    :style="{ '--duree': scene.duree }"
    :data-ciel="scene.bloc === 0 ? 'nuit' : 'aube'"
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
          <template v-if="scene.id === 'nuit'">
            <span>{{ t('design.recit.nuit.1') }}</span> <span>{{ t('design.recit.nuit.2') }}</span>
          </template>
          <template v-else>
            {{ t(`design.recit.${scene.id}.${i + 1}`) }}
          </template>
        </component>
        <!-- Un vrai message, dans l'ordre où elle le lit -->
        <p
          v-if="bulles[scene.id]?.[i]"
          class="bulle"
          :class="bulles[scene.id]![i]"
        >
          {{ t(`design.recit.${scene.id}.bulle${i + 1}`) }}
          <small v-if="scene.id === 'message'">{{ t('design.recit.message.heure1') }}</small>
        </p>
        <p
          v-if="suites[scene.id]"
          class="recit-suite"
        >
          {{ t(`design.recit.${scene.id}.${suites[scene.id]}`) }}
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
.cadre { position: relative; z-index: 2; display: flex; flex-direction: column; justify-content: start; align-items: start; gap: 2rem; height: 100svh; padding: 5.75rem 1.25rem 1.5rem; }
/* Aucun fond derrière les mots : l'image leur garde une zone calme, voir `BRUMES` dans decoupage.ts. */
.temps { max-width: 34rem; }
.recit-titre { font-family: var(--titre); font-weight: 600; font-size: clamp(1.75rem, 1.2rem + 2.2vw, 3.25rem); letter-spacing: -.02em; line-height: 1.08; text-wrap: balance; }
.recit-titre span { display: block; text-wrap: nowrap; }
.recit-suite { margin-top: .875rem; font-size: clamp(1.1875rem, 1rem + .7vw, 1.5rem); font-weight: 500; line-height: 1.35; text-wrap: balance; }
.bulle { margin-top: 1rem; font-size: clamp(1.1875rem, 1rem + .7vw, 1.5rem); }
.scene-nuit .temps { max-width: 29rem; }
.scene-nuit .recit-titre { font-size: clamp(2.375rem, 1.5rem + 3vw, 4.25rem); line-height: 1.02; }
.scene-matin .temps { max-width: 28rem; }

@media (min-aspect-ratio: 19/20) {
  .cadre { justify-content: center; padding: 6.5rem 3.5rem 3rem; }
  .scene-nuit .cadre { padding-bottom: 4rem; }
}

@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  /* Chaque scène dure un écran de plus et recouvre la fin de la précédente : aucun temps mort. */
  .recit-scene { height: calc((var(--duree) + 1) * 100svh); overflow: visible; pointer-events: none; }
  .recit-scene:not(.premiere) { margin-top: -100svh; }
  picture, .cadre { position: sticky; top: 0; }
  .cadre :deep(a) { pointer-events: auto; }
  .en-scene picture { visibility: hidden; }
  .en-scene .cadre { display: grid; grid-template: 100% / 100%; place-content: stretch; gap: 0; }
  .en-scene .temps { grid-area: 1 / 1; align-self: start; justify-self: start; }
}
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-aspect-ratio: 19/20) {
  .en-scene .temps { align-self: center; }
  /* Dans la chambre, les mots sont sur le mur, au-dessus des meubles */
  .en-scene :is(.scene-chambre, .scene-message) .temps, .en-scene .scene-aube .temps-1 { align-self: start; margin-top: 2vh; }
}
</style>
