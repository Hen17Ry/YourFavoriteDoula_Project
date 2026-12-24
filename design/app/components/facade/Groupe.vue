<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <section
    id="groupe"
    class="groupe"
  >
    <FacadeImage
      nom="cour"
      :largeur="1920"
      :hauteur="1000"
      :haut="[900, 1100]"
    />
    <div class="annonce">
      <h2>{{ t('design.groupe.title') }}</h2>
      <p>{{ t('design.groupe.text') }}</p>
    </div>
    <div class="seance">
      <h3>{{ t('design.groupe.session') }}</h3>
      <ol>
        <li
          v-for="n in 4"
          :key="n"
        >
          <h4>{{ t(`design.groupe.steps.${n}.name`) }}</h4>
          <p>{{ t(`design.groupe.steps.${n}.text`) }}</p>
        </li>
      </ol>
      <p class="valider">
        {{ t('design.groupe.check') }}
      </p>
    </div>
    <div class="regles">
      <h3>{{ t('design.groupe.rules') }}</h3>
      <ul>
        <li
          v-for="n in 3"
          :key="n"
        >
          {{ t(`design.groupe.rule.${n}`) }}
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.groupe { position: relative; z-index: 3; background: var(--brume); }
.groupe > :deep(picture > img) { width: 100%; aspect-ratio: 9 / 11; object-fit: cover; }
.annonce { padding: 2.25rem 1.25rem; }
h2 { font-size: clamp(2.125rem, 1.4rem + 2.6vw, 3.5rem); }
.annonce p { margin-top: 1rem; font-size: 1.1875rem; }
.seance { padding: 0 1.25rem 2.5rem; }
h3 { font-size: 1.625rem; font-weight: 600; letter-spacing: -.01em; }
ol { margin: 1.25rem 0; padding: 0; list-style: none; }
/* Le fil de la séance */
ol li { position: relative; padding: 0 0 1.5rem 1.75rem; border-left: 3px solid var(--prune); }
ol li::before { content: ''; position: absolute; left: -9.5px; top: .3rem; width: 1rem; height: 1rem; background: var(--beurre); border: 3px solid var(--prune); }
h4 { margin: 0; font-size: 1.25rem; font-weight: 600; line-height: 1.25; }
.regles { padding: 2.25rem 1.25rem 5rem; background: var(--lilas); }
.regles li { margin-top: .75rem; font-size: 1.375rem; font-weight: 600; line-height: 1.25; }
@media (min-width: 40rem) and (max-width: 63.99rem) { .annonce, .seance, .regles { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .groupe > :deep(picture > img) { aspect-ratio: auto; height: 100svh; }
  .annonce { position: absolute; top: calc(100svh - 3rem); left: 3rem; width: 38rem; padding: 2.5rem; background: var(--craie); transform: translateY(-100%); }
  .seance { padding: 4rem 3rem 3.5rem; }
  ol { display: grid; grid-template-columns: repeat(4, 1fr); margin: 2.5rem 0 1.5rem; }
  ol li { padding: 1.75rem 2.5rem 0 0; border: 0; border-top: 3px solid var(--prune); }
  ol li::before { left: 0; top: -9.5px; }
  .regles { display: flex; align-items: baseline; gap: 3rem; padding: 2.5rem 3rem 6rem; }
  .regles h3 { white-space: nowrap; }
  .regles ul { display: flex; flex-wrap: wrap; gap: .5rem 3rem; }
  .regles li { margin: 0; }
}
</style>
