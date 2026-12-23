<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/fil.css'
import '@fontsource-variable/ysabeau'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.fil.name'), robots: 'noindex' })

const story = ref<HTMLElement | null>(null)

// Le trait avance avec le défilement et s'interrompt après le retour à la maison.
useScrollStory(story, (timeline) => {
  const drawing = story.value!.querySelector<HTMLElement>('.drawing')!
  timeline
    .fromTo('.thread', { strokeDashoffset: 700 }, { strokeDashoffset: 0, duration: 4 }, 0)
    .fromTo('.drawing', { x: 0 }, { x: () => Math.min(0, window.innerWidth - drawing.offsetWidth * 0.92), duration: 3.2 }, 0.8)
    .fromTo('.dusk', { opacity: 0 }, { opacity: 1, duration: 2.4 }, 1.2)
    .fromTo('.scene-1', { opacity: 1 }, { opacity: 0, duration: 0.6 }, 1)
    .fromTo('.scene-2', { opacity: 0 }, { opacity: 1, duration: 0.8 }, 2)
    .to({}, { duration: 0.6 })
})
</script>

<template>
  <div class="dev-design fil">
    <DevMock />
    <header class="top">
      <strong>{{ t('home.title') }}</strong>
      <NuxtLink to="/dev/design/fil/connexion">{{ t('design.landing.login') }}</NuxtLink>
    </header>
    <main>
      <div
        ref="story"
        class="story"
      >
        <div class="stage">
          <div class="dusk" />
          <div class="drawing">
            <FilDrawing />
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
.dusk { position: absolute; inset: 0; background: #1f5468; opacity: 0; }
.scene { position: relative; max-width: 46rem; }
.scene :is(h1, h2) { font-size: clamp(2.375rem, 1.1rem + 5vw, 5.25rem); }
.scene p { margin-top: 1.25rem; font-size: 1.3125rem; max-width: 32rem; color: #dcebf1; }
.drawing { position: relative; order: 1; }
.drawing svg { display: block; width: 100%; height: auto; }
.scene-2 { order: 2; }
.next { padding: 4rem 1.5rem 9rem; background: var(--brume); font-size: 1.3125rem; }
.book { position: fixed; z-index: 6; inset: auto 1.5rem 1.25rem; background: var(--mais); color: var(--encre); --focus: #fff; }
.book:hover { background: #fff; }

@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .drawing { position: absolute; left: 0; bottom: 5.5rem; height: 40svh; aspect-ratio: 2400 / 700; }
  .drawing svg { height: 100%; width: auto; }
  .drawing :deep(.thread) { stroke-dasharray: 1000; stroke-dashoffset: 700; }
  .scene { position: absolute; inset: 5.5rem 1.5rem auto; }
}
@media (min-width: 768px) {
  .book { inset: auto 3rem 2.5rem auto; }
  .top { padding-inline: 3rem; }
  .next { padding-inline: 3rem; }
  .stage { padding-inline: 3rem; }
}
@media (min-width: 768px) and (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .scene { inset: 15svh auto auto 3rem; width: 70vw; }
  .drawing { bottom: 5.5rem; height: 42svh; }
}
</style>
