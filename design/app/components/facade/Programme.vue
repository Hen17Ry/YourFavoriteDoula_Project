<script setup lang="ts">
const { t } = useI18n()
const modules = ['prepare', 'body', 'feed', 'sleep', 'emotions', 'partner'] as const
</script>

<template>
  <section
    id="modules"
    class="balcon"
  >
    <div class="arret">
      <div class="rail">
        <div class="intro">
          <h2>{{ t('design.programme.title') }}</h2>
          <p>{{ t('design.programme.intro') }}</p>
          <p class="valider">
            {{ t('design.programme.check') }}
          </p>
        </div>
        <ol>
          <li
            v-for="(cle, i) in modules"
            :key="cle"
          >
            <FacadeImage
              :nom="`module-${cle}`"
              :largeur="800"
              :hauteur="1000"
            />
            <div class="fiche">
              <p class="semaine">
                {{ t('design.programme.week', { n: i + 1 }) }}
              </p>
              <h3>{{ t(`design.programme.${cle}.name`) }}</h3>
              <dl>
                <dt>{{ t('design.programme.learn') }}</dt>
                <dd>{{ t(`design.programme.${cle}.learn`) }}</dd>
                <dt>{{ t('design.programme.take') }}</dt>
                <dd>{{ t(`design.programme.${cle}.take`) }}</dd>
              </dl>
            </div>
          </li>
        </ol>
      </div>
    </div>
  </section>
</template>

<style scoped>
.balcon { position: relative; z-index: 3; background: var(--craie); }
.intro { padding: 4.5rem 1.25rem 2.5rem; background: var(--rose-peche); }
h2 { font-size: clamp(2.25rem, 1.4rem + 3vw, 3.75rem); }
.intro p { margin-top: 1rem; font-size: 1.1875rem; max-width: 28em; }
ol { margin: 0; padding: 0; list-style: none; }
li :deep(img) { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; }
.fiche { position: relative; padding: 1.5rem 1.25rem 3rem; }
.semaine { font-weight: 600; }
h3 { margin-top: .125rem; font-size: 1.75rem; font-weight: 600; line-height: 1.1; letter-spacing: -.02em; }
dl { display: grid; gap: .125rem; margin: 1rem 0 0; }
dt { font-weight: 600; }
dd { margin: 0 0 .75rem; }
@media (min-width: 40rem) and (max-width: 63.99rem) {
  .intro { padding-inline: 3rem; }
  li { display: grid; grid-template-columns: 1fr 1fr; align-items: center; }
  li:nth-child(even) .fiche { order: -1; }
  .fiche { padding: 2rem 3rem; }
}
@media (min-width: 64rem) {
  /* Sans animation : deux rangées de trois fenêtres. Avec : on longe le balcon. */
  .intro { padding: 7rem 3rem 3rem; }
  ol { display: grid; grid-template-columns: repeat(3, 1fr); }
  .fiche { padding: 1.75rem 2rem 3rem; }
}
@media (min-width: 64rem) and (min-height: 36rem) {
  .en-scene .balcon { height: calc(100svh + var(--course, 0px)); }
  .en-scene .arret { position: sticky; top: 0; height: 100svh; overflow: clip; }
  .en-scene .rail { display: flex; width: max-content; height: 100%; will-change: transform; }
  .en-scene .intro { display: flex; flex-direction: column; justify-content: center; width: min(38vw, 36rem); padding: 5rem 3rem 3rem; }
  .en-scene ol { display: flex; }
  .en-scene li { display: grid; grid-template-rows: minmax(0, 1fr) auto; width: calc((100svh - 17rem) * .8 + 1px); min-width: 27rem; padding-top: 4rem; }
  .en-scene li :deep(img) { height: 100%; aspect-ratio: auto; }
  .en-scene .fiche { height: 17rem; padding: 1.25rem 2.5rem 1.5rem 2rem; border-top: 10px solid var(--rose-clair); }
  .en-scene dl { grid-template-columns: 1fr 1fr; grid-auto-flow: column; grid-template-rows: auto 1fr; gap: 0 1.5rem; }
}
</style>
