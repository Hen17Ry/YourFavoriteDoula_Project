<script setup lang="ts">
import type { Landing } from '~~/server/utils/contents/published'

/** La doula, ou les doulas. Aucune, une ou plusieurs : trois mises en page, jamais une case vide. Les maquettes passent leurs propres fiches. */
const { fiches } = defineProps<{ fiches?: Landing['doulas'] }>()
const { t } = useI18n()
const landing = useLanding()
const doulas = computed(() => fiches ?? landing.value?.doulas ?? [])
const seule = computed(() => doulas.value.length === 1 ? doulas.value[0]! : null)
/** Une ligne vide dans le texte sépare deux paragraphes. */
const paragraphes = (texte: string | null) => (texte ?? '').split(/\n\s*\n/).filter(Boolean)
const reponse = computed(() => landing.value?.answerDelay ? t('landing.doula.answerText', { delay: landing.value.answerDelay }) : t('landing.doula.answerPlain'))
</script>

<template>
  <section
    id="doula"
    class="doula"
  >
    <div
      v-if="doulas.length > 1"
      class="palier"
    >
      <h2>{{ t('landing.doula.titleMany') }}</h2>
      <p>{{ t('landing.doula.many') }}</p>
      <ul class="fenetres">
        <li
          v-for="doula in doulas.slice(0, 4)"
          :key="doula.id"
        >
          <PublishedImage
            :image="doula.portrait"
            sizes="(min-width: 64rem) 24rem, (min-width: 40rem) 45vw, 8rem"
          />
          <h3>{{ doula.firstName }}</h3>
          <p class="langues">
            <DoulaLanguages :list="doula.languages" />
          </p>
          <p class="mots">
            {{ doula.intro }}
          </p>
        </li>
      </ul>
      <p class="reponse">
        {{ reponse }}
      </p>
      <p class="suite">
        <NuxtLink
          class="lien"
          to="/doulas"
        >{{ t('landing.doula.all') }}</NuxtLink>
      </p>
    </div>
    <div
      v-else
      class="presentation"
    >
      <div class="portrait">
        <PublishedImage
          v-if="seule"
          :image="seule.portrait"
          sizes="(min-width: 64rem) 54vw, 100vw"
        />
        <!-- Pas encore de portrait : son bureau, jamais la photo d'une autre personne -->
        <FacadeImage
          v-else
          nom="bureau"
          :largeur="1200"
          :hauteur="1080"
        />
      </div>
      <div class="texte">
        <h2>{{ t('landing.doula.title') }}</h2>
        <template v-if="seule">
          <p class="nom">
            {{ seule.firstName }}
          </p>
          <div class="intro">
            <p
              v-for="p in paragraphes(seule.intro)"
              :key="p"
            >
              {{ p }}
            </p>
          </div>
          <template
            v-for="cle in (['path', 'training', 'love'] as const)"
            :key="cle"
          >
            <template v-if="seule[cle]">
              <h3>{{ t(`landing.doula.${cle}`) }}</h3>
              <p
                v-for="p in paragraphes(seule[cle])"
                :key="p"
              >
                {{ p }}
              </p>
            </template>
          </template>
          <h3>{{ t('landing.doula.languages') }}</h3>
          <p><DoulaLanguages :list="seule.languages" /></p>
        </template>
        <p
          v-else
          class="intro"
        >
          {{ t('landing.doula.none') }}
        </p>
        <h3>{{ t('landing.doula.answer') }}</h3>
        <p>{{ reponse }}</p>
      </div>
    </div>
    <div
      v-if="landing?.role.yes.length"
      class="role"
    >
      <div class="fait">
        <h3>{{ t('landing.doula.does') }}</h3>
        <ul>
          <li
            v-for="ligne in landing.role.yes"
            :key="ligne"
          >
            {{ ligne }}
          </li>
        </ul>
      </div>
      <div class="fait-pas">
        <h3>{{ t('landing.doula.doesNot') }}</h3>
        <ul>
          <li
            v-for="ligne in landing.role.no"
            :key="ligne"
          >
            {{ ligne }}
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.intro, .texte :is(h2, h3, p) { min-width: 0; overflow-wrap: anywhere; }
/* La lumière de sa porte entrouverte traverse le haut de la section. */
.doula { position: relative; z-index: 3; background: linear-gradient(168deg, var(--rose-clair) 0 11rem, transparent 11.1rem), var(--rose-peche); }
.portrait { position: relative; }
.portrait :deep(img), .portrait img { width: 100%; aspect-ratio: 6 / 5; object-fit: cover; }
.texte { padding: 2.5rem 1.25rem; }
h2 { font-size: clamp(2.125rem, 1.4rem + 3vw, 3.75rem); max-width: 10em; }
.nom { margin-top: 1.25rem; font-size: 1.375rem; font-weight: 600; }
.intro { display: grid; gap: .875rem; margin-top: .75rem; font-size: 1.25rem; font-weight: 500; line-height: 1.45; }
.texte p + p { margin-top: .75rem; }
.intro p + p { margin: 0; }
.texte h3 { margin-top: 1.5rem; font-size: 1.1875rem; font-weight: 600; }
.role { display: grid; }
.role h3 { font-size: 1.625rem; font-weight: 600; letter-spacing: -.01em; }
.role ul { margin-top: 1rem; }
.fait, .fait-pas { padding: 2.25rem 1.25rem; }
.fait { background: var(--craie); }
.fait li { padding: .875rem 0; border-top: 2px solid var(--rose-clair); font-size: 1.25rem; font-weight: 500; }
.fait-pas { background: var(--lilas); }
.fait-pas li { padding: .5rem 0; }
/* Plusieurs doulas : chacune à sa fenêtre, sur le même palier */
.palier { padding: 5rem 1.25rem 3.5rem; }
.palier > p { margin-top: 1rem; font-size: 1.1875rem; max-width: 30em; }
.fenetres { display: grid; gap: 2.5rem; margin-top: 2.5rem; }
.fenetres li { display: grid; align-content: start; }
.fenetres img { width: 100%; aspect-ratio: 4 / 5; object-fit: cover; object-position: 50% 25%; border-bottom: 12px solid var(--craie); }
.fenetres h3 { margin-top: 1rem; font-size: 1.625rem; font-weight: 600; letter-spacing: -.01em; }
.fenetres .langues { margin-top: .125rem; font-weight: 600; }
.fenetres .mots { margin-top: .625rem; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; line-clamp: 5; overflow: hidden; }
.suite { margin-top: 2rem; }
.reponse { margin-top: 1.5rem; }
/* Sur téléphone, le portrait à gauche et ses mots à droite : quatre doulas se parcourent d'un geste */
@media (max-width: 39.99rem) {
  .fenetres { gap: 1.75rem; }
  .fenetres li { grid-template-columns: 7.5rem 1fr; grid-template-rows: auto auto 1fr; column-gap: 1.125rem; }
  .fenetres :deep(img), .fenetres img { grid-row: 1 / 4; border-bottom-width: 8px; }
  .fenetres h3 { margin-top: 0; }
}
@media (min-width: 40rem) { .fenetres { grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: 2.5rem 1.75rem; } .fenetres li { max-width: 24rem; } }
@media (min-width: 40rem) and (max-width: 63.99rem) { .palier, .texte, .fait, .fait-pas { padding-inline: 3rem; } }
@media (min-width: 64rem) {
  .palier { padding: 9rem 3rem 4.5rem; }
  .presentation { display: grid; grid-template-columns: 7fr 6fr; align-items: start; }
  /* Texte long : le portrait reste à côté. Texte court : il donne la hauteur, le texte se pose en bas. */
  .portrait { position: sticky; top: 0; padding-top: 7rem; }
  .texte { align-self: end; }
  .portrait :deep(img), .portrait img { aspect-ratio: 1; max-height: 90svh; }
  .texte { padding: 9rem 3rem 4rem 4rem; max-width: 42rem; }
  .role { grid-template-columns: 7fr 4fr; }
  .fait { padding: 4rem 4rem 5rem 3rem; }
  .fait ul { display: grid; grid-template-columns: 1fr 1fr; column-gap: 3rem; }
  .fait-pas { padding: 4rem 3rem 5rem; }
}
</style>
