<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.facade.name'), robots: 'noindex' })

const story = ref<HTMLElement | null>(null)

// On part de sa fenêtre, puis on recule : tout l'immeuble dort.
useScrollStory(story, (timeline, desktop) => {
  timeline
    .fromTo('.zoom', { scale: desktop ? 4 : 3.6 }, { scale: 1, duration: 3, ease: 'power1.inOut' }, 0.3)
    .fromTo('.scene-1', { opacity: 1 }, { opacity: 0, duration: 0.7 }, 0.9)
    .fromTo('.scene-2', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 1.8)
    .to({}, { duration: 0.8 })
})
</script>

<template>
  <div class="dev-design facade">
    <DevMock />
    <header class="top">
      <strong>{{ t('home.title') }}</strong>
      <NuxtLink to="/dev/design/facade/connexion">{{ t('design.landing.login') }}</NuxtLink>
    </header>
    <main>
      <div
        ref="story"
        class="story"
      >
        <div class="stage">
          <div class="building">
            <div class="zoom">
              <FacadeBuilding />
            </div>
          </div>
          <section class="scene scene-1">
            <h1>{{ t('design.landing.scene1.title') }}</h1>
            <p>{{ t('design.landing.scene1.text') }}</p>
          </section>
          <section class="scene scene-2">
            <h2>{{ t('design.landing.scene2.title') }}</h2>
            <p>{{ t('design.landing.scene2.text') }}</p>
          </section>
        </div>
      </div>
      <p class="next">
        {{ t('design.landing.next') }}
      </p>
    </main>
    <NuxtLink
      class="btn book"
      to="#appel"
    >{{ t('design.landing.book') }}</NuxtLink>
  </div>
</template>

<style scoped>
.top { position: absolute; z-index: 5; inset-inline: 0; display: flex; justify-content: space-between; align-items: center; padding: .75rem 1.5rem; color: #fff; --focus: #fff; }
.top a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
.stage { background: var(--nuit); color: #fff; }
.scene { position: relative; max-width: 34rem; }
.scene :is(h1, h2) { font-size: clamp(2rem, 1.1rem + 3.6vw, 4rem); }
.scene p { margin-top: 1rem; font-size: 1.1875rem; max-width: 30rem; color: #dcebdf; }
.building { height: 26rem; order: 1; overflow: clip; }
.zoom { height: 100%; }
.building svg { display: block; width: 100%; height: 100%; overflow: visible; }
.scene-2 { order: 2; }
.next { padding: 4rem 1.5rem 9rem; background: var(--celadon); font-size: 1.1875rem; }
.book { position: fixed; z-index: 6; inset: auto 1.5rem 1.25rem; background: var(--beurre); color: var(--encre); --focus: #fff; }
.book:hover { background: var(--beurre-pale); }

@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .building { position: absolute; inset: 40svh 0 0; height: auto; }
  .zoom { transform-origin: 9% 53%; transform: scale(3.6); }
  .scene { position: absolute; inset: 5.5rem 1.5rem auto; }
}
@media (min-width: 768px) {
  .book { inset: auto auto 2.5rem 3rem; }
  .top { padding-inline: 3rem; }
  .next { padding-inline: 3rem; }
}
@media (min-width: 768px) and (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .scene { inset-inline: 3rem; }
  .zoom { transform-origin: 24% 42%; }
}
@media (min-width: 1024px) {
  .stage { grid-template-columns: 1fr 1fr; padding-inline: 3rem; }
  .building { height: 100%; grid-row: 1 / 3; grid-column: 2; }
}
@media (min-width: 1024px) and (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .building { inset: 0 0 0 auto; width: 100%; padding-left: 48vw; }
  .zoom { transform-origin: 9% 48%; transform: scale(4); }
  .scene { inset: 26svh auto auto 3rem; width: 40vw; max-width: 34rem; }
}
</style>
