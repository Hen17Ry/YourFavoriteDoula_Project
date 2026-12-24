<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'
import { DUREES } from '~~/design/app/facade3d/decoupage'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.facade.name'), robots: 'noindex' })

// Moment où chaque phrase apparaît, en part de sa scène. -1 : présente dès l'arrivée, pour que rien
// ne disparaisse sous les yeux de la lectrice quand la 3D prend le relais.
const scenes = [
  { id: 'nuit', phrases: [-1, -1, -1] },
  { id: 'rideau', phrases: [0.0, 0.24] },
  { id: 'chambre', phrases: [0.03, 0.57] },
  { id: 'reponse', phrases: [0.2] },
  { id: 'autres', phrases: [0.05] },
  { id: 'aube', phrases: [0.05] },
  { id: 'matin', phrases: [0.0, 0.16] },
] as const
const modules = ['prepare', 'body', 'feed', 'sleep', 'emotions', 'partner'] as const
const image = (n: number, format: string) => `/facade/images/scene-${n}-${format}.webp`

useHead({
  link: [
    { rel: 'preload', as: 'image', href: image(1, 'haut'), media: '(max-aspect-ratio: 19/20)', fetchpriority: 'high' },
    { rel: 'preload', as: 'image', href: image(1, 'large'), media: '(min-aspect-ratio: 19/20)', fetchpriority: 'high' },
  ],
})

const story = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const { enScene, qualite } = useRecit3D(story, canvas)
</script>

<template>
  <div class="dev-design facade">
    <header class="haut">
      <strong>{{ t('home.title') }}</strong>
      <nav :aria-label="t('design.landing.nav')">
        <NuxtLink
          class="connexion"
          to="/dev/design/facade/connexion"
        >{{ t('design.landing.login') }}</NuxtLink>
        <a
          class="btn"
          href="#appel"
        >{{ t('design.landing.bookShort') }}<span class="long">&nbsp;{{ t('design.landing.bookEnd') }}</span></a>
      </nav>
    </header>
    <main
      ref="story"
      class="recit"
      :class="{ 'en-scene': enScene }"
      :data-qualite="qualite"
    >
      <div
        class="plateau"
        aria-hidden="true"
      >
        <canvas ref="canvas" />
      </div>
      <section
        v-for="(scene, i) in scenes"
        :id="scene.id === 'matin' ? 'appel' : undefined"
        :key="scene.id"
        class="recit-scene"
        :class="`scene-${scene.id}`"
        :style="{ '--duree': DUREES[i] }"
      >
        <picture>
          <source
            media="(max-aspect-ratio: 19/20)"
            :srcset="image(i + 1, 'haut')"
            width="900"
            height="1600"
          >
          <img
            :src="image(i + 1, 'large')"
            width="1600"
            height="1000"
            alt=""
            :loading="i ? 'lazy' : 'eager'"
            :fetchpriority="i ? undefined : 'high'"
          >
        </picture>
        <div class="recit-texte">
          <component :is="i ? 'h2' : 'h1'">
            <span
              v-for="(moment, n) in scene.phrases"
              :key="n"
              :data-a="moment"
            >{{ t(`design.recit.${scene.id}.${n + 1}`) }}{{ ' ' }}</span>
          </component>
          <ol v-if="scene.id === 'aube'">
            <li
              v-for="(module, n) in modules"
              :key="module"
              :data-a="0.2 + n * 0.09"
            >
              {{ t(`design.recit.modules.${module}`) }}
            </li>
          </ol>
          <p
            v-if="scene.id === 'matin'"
            data-a="0.26"
          >
            <a
              class="btn"
              href="#appel"
            >{{ t('design.recit.book') }}</a>
          </p>
        </div>
      </section>
    </main>
    <DevMock />
  </div>
</template>

<style scoped>
.haut { position: fixed; z-index: 6; inset: 0 0 auto; display: flex; justify-content: space-between; align-items: center; gap: .75rem; padding: .75rem 1.25rem; pointer-events: none; }
.haut > * { pointer-events: auto; }
.haut nav { display: flex; align-items: center; gap: .875rem; }
.haut .btn { min-height: 2.75rem; padding: .375rem .875rem; font-size: 1rem; }
.haut :is(strong, a) { white-space: nowrap; }
.long { display: none; }
@media (min-width: 40rem) { .long { display: inline; } }
.connexion { display: inline-flex; align-items: center; font-weight: 500; text-decoration: underline; text-underline-offset: 4px; }

/* Par défaut (sans JavaScript, ou en version calme) : une image et son texte par écran. */
.recit { position: relative; background: var(--lilas); }
.plateau { display: none; }
.recit-scene { position: relative; display: grid; min-height: 100svh; }
.recit-scene > * { grid-area: 1 / 1; }
picture { position: relative; z-index: 0; height: 100svh; overflow: clip; }
picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
.recit-texte { position: relative; z-index: 2; align-self: start; justify-self: start; max-width: 100%; margin-top: 5.75rem; padding-inline: 1.25rem; }
/* Un banc de brume qui entre par le bord de l'écran garde le texte lisible. */
.recit-scene { overflow: clip; }
.recit-texte::before { content: ''; position: absolute; z-index: -1; top: -5.75rem; left: 0; width: 100vw; height: 26rem; background: linear-gradient(var(--voile, #d9cff0) 45%, transparent); opacity: calc(.86 * var(--brume-texte, 1)); }
.recit-texte :is(h1, h2) { font-size: clamp(2rem, 1.35rem + 3vw, 4.25rem); max-width: 13em; text-wrap: balance; }
.recit-texte span { display: block; }
.recit-texte span + span { margin-top: .35em; }
.recit-texte ol { display: grid; gap: .5rem; margin: 1.5rem 0 0; padding: 0; list-style: none; font-size: 1.1875rem; font-weight: 500; }
.recit-texte p { margin-top: 2rem; }
.scene-chambre { --voile: #ead9e4; }
.scene-aube, .scene-matin { --voile: #fbe9da; }

@media (min-aspect-ratio: 19/20) {
  .haut { padding: 1.25rem 3rem; }
  .haut nav { gap: 1.5rem; }
  .recit-texte { margin-top: 27svh; padding-inline: 3rem; width: min(50vw, 44rem); }
  .recit-texte::before { top: -27svh; width: 62vw; height: 100svh; background: linear-gradient(90deg, var(--voile, #d9cff0) 25%, transparent); }
}

/* Récit animé : la page a la même hauteur avant et après le chargement de la 3D. */
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .recit-scene { height: calc(var(--duree) * 100svh); }
  picture { position: sticky; top: 0; }
  .recit-texte { position: sticky; top: 5.75rem; margin-top: 5.75rem; margin-bottom: 40svh; }
  .plateau { display: block; position: sticky; z-index: 1; top: 0; height: 100svh; margin-bottom: -100svh; opacity: 0; transition: opacity .9s; pointer-events: none; }
  .plateau canvas { display: block; width: 100%; height: 100%; }
  .en-scene .plateau { opacity: 1; }
}
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) and (min-aspect-ratio: 19/20) {
  .recit-texte { top: 27svh; margin-top: 27svh; }
}
</style>
