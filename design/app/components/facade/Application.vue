<script setup lang="ts">
const { t } = useI18n()
const ecrans = [
  { cle: 'program', chemin: 'programme' },
  { cle: 'plan', chemin: 'plan' },
  { cle: 'questions', chemin: 'questions' },
] as const
</script>

<template>
  <section
    id="application"
    class="appli"
  >
    <div class="titre">
      <h2>{{ t('design.appli.title') }}</h2>
      <p>{{ t('design.appli.intro') }}</p>
    </div>
    <ul>
      <li
        v-for="{ cle, chemin } in ecrans"
        :key="cle"
      >
        <!-- Le vrai écran de la maquette, réduit. Inerte ici : le lien dessous l'ouvre en entier -->
        <div
          class="telephone"
          inert
        >
          <FacadeEcran :nom="chemin" />
        </div>
        <div class="legende">
          <h3>{{ t(`design.appli.${cle}.name`) }}</h3>
          <p>{{ t(`design.appli.${cle}.text`) }}</p>
          <NuxtLink
            class="lien"
            :to="`/dev/design/facade/application/${chemin}`"
          >{{ t('design.appli.see', { name: t(`design.appli.${cle}.name`) }) }}</NuxtLink>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.appli { position: relative; z-index: 4; padding: 4rem 1.25rem 0; background: var(--sauge); }
h2 { font-size: clamp(2.25rem, 1.4rem + 3.4vw, 4.25rem); max-width: 8em; }
.titre p { margin-top: 1rem; }
ul { display: grid; gap: 3.5rem; margin-top: 2.5rem; }
.telephone { width: 18.5rem; aspect-ratio: 390 / 760; border: 9px solid var(--prune); border-radius: 34px; overflow: hidden; background: var(--craie); }
.telephone > :deep(*) { width: 390px; height: 760px; zoom: .713; }
li:nth-child(even) .telephone { margin-left: auto; }
.legende { margin-top: 1.25rem; }
h3 { font-size: 1.5rem; font-weight: 600; line-height: 1.15; letter-spacing: -.01em; }
.legende p { margin-top: .5rem; }
@media (min-width: 40rem) and (max-width: 63.99rem) {
  .appli { padding-inline: 3rem; }
  li { display: grid; grid-template-columns: auto 1fr; gap: 2.5rem; align-items: center; }
  li:nth-child(even) .legende { order: -1; }
}
@media (min-width: 64rem) {
  .appli { padding: 7rem 3rem 0; }
  .titre { display: flex; justify-content: space-between; align-items: end; gap: 3rem; }
  .titre p { max-width: 20em; }
  ul { grid-template-columns: repeat(3, 1fr); gap: 2.5rem; width: min(100%, 74rem); margin: 4rem auto 0; }
  /* Les téléphones descendent l'un après l'autre ; le dernier dépasse sur la cour. */
  li { display: flex; flex-direction: column; align-items: center; }
  li:nth-child(even) .telephone { margin-left: 0; }
  li:nth-child(2) { flex-direction: column-reverse; justify-content: start; padding-top: 2rem; }
  li:nth-child(2) .legende { margin: 0 0 1.5rem; }
  li:nth-child(3) { padding-top: 4.5rem; margin-bottom: -7rem; }
  .legende { width: 18.5rem; }
}
</style>
