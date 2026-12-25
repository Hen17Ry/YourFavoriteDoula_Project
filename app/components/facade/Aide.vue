<script setup lang="ts">
const { t } = useI18n()
const later = getContent('later')
const lignes = [
  { cle: 'prepare', bientot: false },
  { cle: 'ask', bientot: true },
  { cle: 'doubt', bientot: true },
  { cle: 'price', bientot: false },
] as const
</script>

<template>
  <section
    id="aide"
    class="aide"
  >
    <h2>{{ t('landing.aide.title') }}</h2>
    <ul>
      <li
        v-for="{ cle, bientot } in lignes"
        :key="cle"
      >
        <p class="pese">
          {{ t(`landing.aide.${cle}.q`) }}
        </p>
        <FacadeImage
          :nom="`aide-${cle}`"
          :largeur="900"
          :hauteur="900"
        />
        <div class="aide-texte">
          <p>{{ t(`landing.aide.${cle}.a`) }}</p>
          <p
            v-if="bientot"
            class="valider"
          >
            {{ later.value }} <ContentMark of="later" />
          </p>
        </div>
      </li>
    </ul>
    <!-- Le store qui se lève sur l'aube -->
    <div
      class="store"
      aria-hidden="true"
    />
  </section>
</template>

<style scoped>
/* On vient d'entrer dans un rideau éclairé : la section commence dans ses plis. */
.aide { position: relative; z-index: 3; padding: 7rem 1.25rem 5rem; background: repeating-linear-gradient(90deg, rgb(217 140 90 / .1) 0 6px, transparent 14px 34px, rgb(217 140 90 / .07) 46px) 0 0 / 100% 34rem no-repeat, linear-gradient(var(--abricot), var(--beurre) 34rem); }
h2 { font-size: clamp(2.5rem, 1.4rem + 4.6vw, 5.25rem); max-width: 8em; }
ul { display: grid; gap: 3.5rem; margin-top: 3rem; }
li { display: grid; grid-template-columns: 1fr; }
.pese { padding: 1.5rem 1.25rem; background: var(--rose-clair); font-size: 1.5rem; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; text-wrap: balance; }
li :deep(img) { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; }
.aide-texte { padding: 1.5rem 1.25rem; background: var(--craie); font-size: 1.1875rem; }
.valider { margin-top: .75rem; }
.store { position: absolute; inset: auto 0 0; height: 1.25rem; background: var(--craie); border-top: 3px solid var(--rose); }
.store::after { content: ''; position: absolute; top: 100%; left: 50%; width: 3px; height: 3.5rem; background: linear-gradient(var(--prune-clair) calc(100% - 14px), transparent 0), radial-gradient(circle at 50% calc(100% - 7px), var(--prune-clair) 6px, transparent 7px); box-sizing: content-box; padding-inline: 6px; margin-left: -7px; background-size: 3px 100%, 100% 100%; background-position: 50% 0; background-repeat: no-repeat; }
@media (min-width: 64rem) {
  .aide { padding: 9rem 3rem 8rem; }
  ul { gap: 0; margin-top: 4.5rem; }
  /* Quatre lignes décalées : le poids, l'objet, la réponse */
  li { grid-template-columns: 5fr 4fr 5fr; align-items: stretch; width: min(100%, 78rem); }
  li:nth-child(even) { margin-left: auto; }
  li + li { margin-top: -1.5rem; }
  .pese { display: flex; align-items: end; padding: 2.5rem; font-size: clamp(1.75rem, 2.3vw, 2.375rem); }
  li :deep(img) { aspect-ratio: 1; }
  .aide-texte { display: flex; flex-direction: column; justify-content: end; padding: 2.5rem; font-size: 1.3125rem; }
}
</style>
