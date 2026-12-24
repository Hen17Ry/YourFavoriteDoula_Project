<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <section
    id="doula"
    class="doula"
  >
    <div class="presentation">
      <!-- Emplacement du portrait : aucune photo d'une autre personne en attendant -->
      <div class="portrait">
        <FacadeImage
          nom="bureau"
          :largeur="1200"
          :hauteur="1080"
        />
        <p>{{ t('design.doula.portrait') }}<span class="valider">{{ t('design.landing.todo') }}</span></p>
      </div>
      <div class="texte">
        <h2>{{ t('design.doula.title') }}</h2>
        <p class="nom">
          {{ t('design.doula.name') }} <span class="valider">{{ t('design.landing.todo') }}</span>
        </p>
        <h3>{{ t('design.doula.path') }}</h3>
        <p>{{ t('design.doula.pathText') }} <span class="valider">{{ t('design.landing.todo') }}</span></p>
        <h3>{{ t('design.doula.way') }}</h3>
        <p>{{ t('design.doula.wayText') }} <span class="valider">{{ t('design.landing.todo') }}</span></p>
      </div>
    </div>
    <div class="role">
      <div class="fait">
        <h3>{{ t('design.doula.does') }}</h3>
        <ul>
          <li
            v-for="n in 4"
            :key="n"
          >
            {{ t(`design.doula.yes.${n}`) }}
          </li>
        </ul>
      </div>
      <div class="fait-pas">
        <h3>{{ t('design.doula.doesNot') }}</h3>
        <ul>
          <li
            v-for="n in 3"
            :key="n"
          >
            {{ t(`design.doula.no.${n}`) }}
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* La lumière de sa porte entrouverte traverse le haut de la section. */
.doula { position: relative; z-index: 3; background: linear-gradient(168deg, var(--beurre) 0 11rem, transparent 11.1rem), var(--abricot); }
.portrait { position: relative; }
.portrait :deep(img) { width: 100%; aspect-ratio: 6 / 5; object-fit: cover; }
.portrait p { position: absolute; left: 1.25rem; bottom: 1.25rem; padding: .5rem .875rem; background: var(--craie); font-weight: 600; }
.portrait .valider { margin-left: .5rem; }
.texte { padding: 2.5rem 1.25rem; }
h2 { font-size: clamp(2.125rem, 1.4rem + 3vw, 3.75rem); max-width: 10em; }
.nom { margin-top: 1.25rem; font-size: 1.375rem; font-weight: 600; }
.texte h3 { margin-top: 1.5rem; font-size: 1.1875rem; font-weight: 600; }
.role { display: grid; }
.role h3 { font-size: 1.625rem; font-weight: 600; letter-spacing: -.01em; }
.role ul { margin-top: 1rem; }
.fait, .fait-pas { padding: 2.25rem 1.25rem; }
.fait { background: var(--craie); }
.fait li { padding: .875rem 0; border-top: 2px solid var(--abricot); font-size: 1.25rem; font-weight: 500; }
.fait-pas { background: var(--lilas); }
.fait-pas li { padding: .5rem 0; }
@media (min-width: 64rem) {
  .presentation { display: grid; grid-template-columns: 7fr 6fr; align-items: end; }
  .portrait { padding-top: 7rem; }
  .portrait :deep(img) { aspect-ratio: 1; max-height: 90svh; }
  .portrait p { left: 3rem; bottom: 2rem; }
  .texte { padding: 9rem 3rem 4rem 4rem; max-width: 42rem; }
  .role { grid-template-columns: 7fr 4fr; }
  .fait { padding: 4rem 4rem 5rem 3rem; }
  .fait ul { display: grid; grid-template-columns: 1fr 1fr; column-gap: 3rem; }
  .fait-pas { padding: 4rem 3rem 5rem; }
}
</style>
