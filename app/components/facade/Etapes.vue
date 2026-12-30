<script setup lang="ts">
const { t } = useI18n()
const { callMinutes } = useSite()
const etapes = ['call', 'join', 'weeks'] as const
</script>

<template>
  <section
    id="etapes"
    class="etapes"
  >
    <div class="cage">
      <FacadeImage
        nom="escalier"
        :largeur="900"
        :hauteur="1300"
      />
    </div>
    <div class="paliers">
      <h2>{{ t('landing.etapes.title') }}</h2>
      <ol>
        <li
          v-for="(cle, i) in etapes"
          :key="cle"
        >
          <span
            class="numero"
            aria-hidden="true"
          >{{ i + 1 }}</span>
          <h3>{{ t(`landing.etapes.${cle}.name`) }}</h3>
          <p>{{ t(`landing.etapes.${cle}.text`, { n: callMinutes }) }}</p>
        </li>
      </ol>
      <p class="actions">
        <NuxtLink
          class="btn"
          to="/reserver"
        >{{ t('landing.header.book') }}</NuxtLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.etapes { position: relative; z-index: 3; background: var(--sauge); }
.cage :deep(img) { width: 100%; aspect-ratio: 1; object-fit: cover; }
.paliers { padding: 2.5rem 1.25rem 4rem; }
h2 { font-size: clamp(2.125rem, 1.4rem + 2.8vw, 3.5rem); max-width: 11em; }
ol { margin: 2rem 0 0; padding: 0; list-style: none; }
/* Trois marches : chaque étape descend et avance d'un cran. */
li { position: relative; padding: 1.25rem 1.25rem 1.75rem; background: var(--craie); }
li:nth-child(2) { margin-left: 1rem; background: var(--beurre); }
li:nth-child(3) { margin-left: 2rem; background: var(--rose-clair); }
.numero { position: absolute; right: 1.25rem; top: .5rem; font-size: 3.5rem; font-weight: 700; line-height: 1; color: var(--lilas-profond); }
h3 { padding-right: 3rem; font-size: 1.5rem; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; }
li p { margin-top: .625rem; }
.actions { margin-top: 2rem; }
@media (min-width: 64rem) {
  .etapes { display: grid; grid-template-columns: 5fr 7fr; }
  .cage :deep(img) { position: sticky; top: 0; height: 100svh; aspect-ratio: auto; }
  .paliers { padding: 8rem 3rem 8rem 5rem; }
  ol { margin-top: 3.5rem; }
  li { width: min(100%, 30rem); padding: 2rem 2rem 2.5rem; }
  li:nth-child(2) { margin-left: clamp(2rem, 6vw, 7rem); }
  li:nth-child(3) { margin-left: clamp(4rem, 12vw, 14rem); }
}
</style>
