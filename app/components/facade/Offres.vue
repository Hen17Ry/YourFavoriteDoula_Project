<script setup lang="ts">
const { t, localeProperties } = useI18n()
const offres = [{ cle: 'group', prix: 'priceGroup' }, { cle: 'solo', prix: 'priceSolo' }] as const
</script>

<template>
  <section
    id="offres"
    class="offres"
  >
    <h2>{{ t('landing.offres.title') }}</h2>
    <div class="fil-linge">
      <article
        v-for="{ cle, prix } in offres"
        :key="cle"
        :class="cle"
      >
        <span
          class="pince"
          aria-hidden="true"
        /><span
          class="pince droite"
          aria-hidden="true"
        />
        <h3>{{ t(`landing.offres.${cle}.name`) }}</h3>
        <p class="prix">
          <strong v-if="getContent(prix).value">{{ formatPrice(getContent(prix).value!, localeProperties.language) }}</strong> {{ t(`landing.offres.${cle}.per`) }}
        </p>
        <p v-if="getContent('installments').value">
          {{ getContent('installments').value }}. <ContentMark :of="prix" />
        </p>
        <ul class="contenu">
          <li
            v-for="n in 3"
            :key="n"
          >
            {{ t(`landing.offres.${cle}.${n}`) }}
          </li>
        </ul>
        <div class="choisir">
          <h4>{{ t('landing.offres.choose') }}</h4>
          <ul>
            <li
              v-for="n in 3"
              :key="n"
            >
              {{ t(`landing.offres.${cle}.if${n}`) }}
            </li>
          </ul>
        </div>
      </article>
    </div>
    <p class="hesite">
      {{ t('landing.offres.unsure') }}
    </p>
    <p class="actions">
      <NuxtLink
        class="btn"
        to="/reserver"
      >{{ t('landing.header.book') }}</NuxtLink>
    </p>
  </section>
</template>

<style scoped>
.offres { position: relative; z-index: 3; overflow-x: clip; padding: 4rem 1.25rem 4.5rem; background: linear-gradient(var(--lilas), var(--brume) 30rem); }
h2 { font-size: clamp(2.25rem, 1.4rem + 3.4vw, 4.25rem); max-width: 9em; }
.fil-linge { display: grid; gap: 3.5rem; margin-top: 3.5rem; }
/* Deux draps sur un fil : le fil traverse l'écran, le bas des draps ondule à peine. */
article { position: relative; padding: 2.5rem 1.5rem 3.5rem; background: linear-gradient(90deg, transparent 0 12%, rgb(58 46 74 / .035) 16%, transparent 24% 55%, rgb(58 46 74 / .03) 61%, transparent 70%), var(--craie); clip-path: polygon(-50% -40px, 150% -40px, 150% 0, 100% 0, 99% calc(100% - 10px), 80% 100%, 52% calc(100% - 12px), 26% 100%, .8% calc(100% - 8px), 0 0, -50% 0); }
article::before { content: ''; position: absolute; top: -2px; left: -50vw; width: 200vw; height: 3px; background: var(--prune-clair); }
.solo { background-color: var(--rose-peche); }
.pince { position: absolute; top: -14px; left: 1.5rem; width: 10px; height: 34px; background: linear-gradient(var(--rose) 45%, var(--prune-clair) 45% 55%, var(--rose) 55%); }
.pince.droite { left: auto; right: 1.5rem; }
h3 { font-size: 1.5rem; font-weight: 600; }
.prix strong { display: block; font-size: 4rem; font-weight: 700; letter-spacing: -.04em; line-height: 1.05; }
.contenu { margin: 1.5rem 0; }
.contenu li { padding: .625rem 0; border-top: 2px solid var(--rose-clair); font-weight: 500; }
.solo .contenu li { border-color: var(--craie); }
h4 { margin: 0; font-weight: 600; font-size: 1.125rem; }
.choisir li { position: relative; margin-top: .375rem; padding-left: 1.25rem; }
.choisir li::before { content: ''; position: absolute; left: 0; top: .6em; width: .5rem; height: .5rem; background: var(--prune-clair); }
.offres .hesite, .offres .actions { max-width: none; }
.hesite { margin-top: 3rem; font-size: 1.375rem; font-weight: 600; }
.offres .actions { margin-top: 1rem; }
@media (min-width: 40rem) and (max-width: 63.99rem) { .offres { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .offres { padding: 7rem 3rem 7rem; }
  .fil-linge { grid-template-columns: 7fr 5fr; gap: 5rem; align-items: start; width: min(100%, 76rem); margin: 5rem auto 0; }
  article { padding: 3.5rem 3rem 4.5rem; }
  .group { padding-bottom: 5.5rem; }
  .group .prix strong { font-size: 7rem; }
  .hesite { margin: 3.5rem auto 0; width: min(100%, 76rem); }
  .offres .actions { width: min(100%, 76rem); margin-inline: auto; }
}
</style>
