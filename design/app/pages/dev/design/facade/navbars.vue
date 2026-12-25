<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

const { t } = useI18n()
useMaquette(() => t('design.index.navbars'))
/** Chaque état, sur l'image du récit où on le rencontre. */
const etats = [
  { cle: 'sky', ciel: 'haut', scene: 1 },
  { cle: 'night', ciel: 'nuit', scene: 5 },
  { cle: 'dawn', ciel: 'aube', scene: 6 },
  { cle: 'reading', ciel: 'craie', scene: 0 },
] as const
</script>

<template>
  <div class="dev-design facade">
    <main>
      <h1>{{ t('design.navbars.title') }}</h1>
      <p>{{ t('design.navbars.intro') }}</p>
      <section
        v-for="v in (['a', 'b'] as const)"
        :key="v"
      >
        <h2>{{ t(`design.navbars.${v}`) }}</h2>
        <p>{{ t(`design.navbars.${v}Text`) }}</p>
        <p>
          <NuxtLink
            class="lien"
            :to="`/dev/design/facade?navbar=${v}`"
          >{{ t('design.navbars.live') }}</NuxtLink>
        </p>
        <!-- Images de démonstration : les liens y sont inertes -->
        <figure
          v-for="e in etats"
          :key="e.cle"
        >
          <figcaption>{{ t(`design.navbars.${e.cle}`) }}</figcaption>
          <div
            v-for="cote in ['large', 'haut']"
            :key="cote"
            class="vue"
            :class="cote"
            inert
          >
            <FacadeEntete
              :version="v"
              :fige="e.ciel"
            />
            <img
              v-if="e.scene"
              :src="`/facade/images/scene-${e.scene}-${cote}.webp`"
              alt=""
              loading="lazy"
            >
          </div>
        </figure>
      </section>
    </main>
    <DevMock />
  </div>
</template>

<style scoped>
main { padding: 3rem 1.25rem 4rem; }
h1 { font-size: clamp(2.25rem, 1.4rem + 3vw, 3.75rem); }
main > p { margin-top: .75rem; }
section { margin-top: 3.5rem; }
h2 { font-size: 2rem; }
h2 + p { margin-top: .5rem; }
figure { display: grid; gap: .75rem 1.5rem; margin: 1.5rem 0 0; }
figcaption { grid-column: 1 / -1; font-weight: 600; }
.vue { position: relative; height: 13rem; overflow: hidden; background: var(--craie); border: 2px solid var(--rose-clair); }
.vue > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 0; }
.vue.haut { max-width: 24.5rem; }
.vue.large { display: none; }
@media (min-width: 64rem) {
  main { padding: 4rem 3rem; }
  figure { grid-template-columns: 1fr 24.5rem; }
  .vue.large { display: block; min-width: 0; }
}
@media (min-width: 64rem) and (max-width: 95rem) { figure { grid-template-columns: 1fr; } }
</style>
