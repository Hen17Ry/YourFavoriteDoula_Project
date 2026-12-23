<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/creux.css'
import '@fontsource-variable/figtree'
import '@fontsource/young-serif'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.creux.name'), robots: 'noindex' })

const story = ref<HTMLElement | null>(null)

// La lumière monte un peu, et une grande forme encore vide apparaît derrière elle.
useScrollStory(story, (timeline, desktop) => {
  timeline
    .fromTo('.figure', { scale: desktop ? 1.35 : 1.3, yPercent: desktop ? 6 : 4 }, { scale: 1, yPercent: 0, duration: 3, ease: 'power1.inOut' }, 0.2)
    .fromTo('.scene-1', { opacity: 1 }, { opacity: 0, duration: 0.7 }, 0.9)
    .fromTo('.dusk', { opacity: 0 }, { opacity: 1, duration: 2 }, 1.2)
    .fromTo('.support', { opacity: 0, rotation: -40, svgOrigin: '450 560' }, { opacity: 0.3, rotation: 0, svgOrigin: '450 560', duration: 1.8, ease: 'power1.out' }, 1.6)
    .fromTo('.scene-2', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 1.8)
    .to({}, { duration: 0.9 })
})
</script>

<template>
  <div class="dev-design creux">
    <DevMock />
    <header class="top">
      <strong>{{ t('home.title') }}</strong>
      <NuxtLink to="/dev/design/creux/connexion">{{ t('design.landing.login') }}</NuxtLink>
    </header>
    <main>
      <div
        ref="story"
        class="story"
      >
        <div class="stage">
          <div class="dusk" />
          <div class="figure">
            <CreuxFigure />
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
.top strong { font-family: var(--titre); font-weight: 400; font-size: 1.125rem; }
.top a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
.stage { background: var(--nuit); color: #fff; }
.dusk { position: absolute; inset: 0; background: #54213f; opacity: 0; }
.scene { position: relative; max-width: 36rem; }
.scene :is(h1, h2) { font-size: clamp(2rem, 1rem + 3.7vw, 4.25rem); }
.scene p { margin-top: 1rem; font-size: 1.1875rem; max-width: 29rem; color: #f8e0ec; }
.figure { position: relative; order: 1; max-width: 32rem; }
.figure svg { display: block; width: 100%; height: auto; overflow: visible; }
.figure :deep(.support) { opacity: .3; }
.scene-2 { order: 2; }
.next { padding: 4rem 1.5rem 9rem; background: var(--abricot); font-size: 1.1875rem; }
.book { position: fixed; z-index: 6; inset: auto 1.5rem 1.25rem; background: #fff6ec; color: var(--encre); --focus: #fff; }
.book:hover { background: var(--lilas); }

@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .figure { position: absolute; max-width: none; height: 44svh; aspect-ratio: 1; bottom: 13svh; left: 50%; margin-left: -22svh; transform-origin: 45% 60%; transform: translateY(4%) scale(1.3); }
  .figure :deep(.support) { opacity: 0; }
  .scene { position: absolute; inset: 5.5rem 1.5rem auto; }
}
@media (min-width: 768px) {
  .book { inset: auto auto 2.5rem 3rem; }
  .top { padding-inline: 3rem; }
  .next { padding-inline: 3rem; }
}
@media (min-width: 768px) and (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .scene { inset-inline: 3rem; }
}
@media (min-width: 1024px) {
  .stage { grid-template-columns: 1fr 1fr; padding-inline: 3rem; }
  .figure { grid-row: 1 / 3; grid-column: 2; }
}
@media (min-width: 1024px) and (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .figure { height: 88svh; left: auto; right: 2vw; bottom: 2svh; margin: 0; transform: translateY(6%) scale(1.35); }
  .scene { inset: 24svh auto auto 3rem; width: 42vw; max-width: 36rem; }
}
</style>
