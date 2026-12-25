<script setup lang="ts">
import type { ContentTypes } from '~/composables/useContent'

/** Présentation de la doula. Les contenus viennent de i18n/contenus/fr.json ; les maquettes en passent d'autres. */
interface Fiche { portrait: ContentTypes['doulaPortrait'] | null, name: string | null, intro: string | null, path: string | null, training: string | null }
const { fiche = {
  portrait: getContent('doulaPortrait').value,
  name: getContent('doulaName').value,
  intro: getContent('doulaIntro').value,
  path: getContent('doulaPath').value,
  training: getContent('doulaTraining').value,
} } = defineProps<{ fiche?: Fiche }>()
const { t } = useI18n()
const delay = getContent('answerDelay').value
const role = getContent('doulaRole').value
const parties = [{ cle: 'path', contenu: 'doulaPath' }, { cle: 'training', contenu: 'doulaTraining' }] as const
// En production, un titre sans texte n'est pas affiché
const dev = import.meta.dev
/** Une ligne vide dans le texte sépare deux paragraphes. */
const paragraphes = (texte: string) => texte.split(/\n\s*\n/)
</script>

<template>
  <section
    id="doula"
    class="doula"
  >
    <div class="presentation">
      <div class="portrait">
        <img
          v-if="fiche.portrait"
          :src="`/${fiche.portrait.file}`"
          :width="fiche.portrait.width"
          :height="fiche.portrait.height"
          :alt="fiche.portrait.alt"
          loading="lazy"
          decoding="async"
        >
        <!-- En attendant le portrait : son bureau, jamais la photo d'une autre personne -->
        <FacadeImage
          v-else
          nom="bureau"
          :largeur="1200"
          :hauteur="1080"
        />
      </div>
      <div class="texte">
        <h2>{{ t('landing.doula.title') }}</h2>
        <p class="nom">
          {{ fiche.name }} <ContentMark
            v-if="!fiche.name"
            of="doulaName"
          />
        </p>
        <div
          v-if="fiche.intro"
          class="intro"
        >
          <p
            v-for="p in paragraphes(fiche.intro)"
            :key="p"
          >
            {{ p }}
          </p>
        </div>
        <p v-else>
          <ContentMark of="doulaIntro" />
        </p>
        <template
          v-for="{ cle, contenu } in parties"
          :key="cle"
        >
          <template v-if="fiche[cle] || dev">
            <h3>{{ t(`landing.doula.${cle}`) }}</h3>
            <p
              v-for="p in paragraphes(fiche[cle] ?? '').filter(Boolean)"
              :key="p"
            >
              {{ p }}
            </p>
            <p v-if="!fiche[cle]">
              <ContentMark :of="contenu" />
            </p>
          </template>
        </template>
        <h3>{{ t('landing.doula.answer') }}</h3>
        <p>
          {{ delay ? t('landing.doula.answerText', { delay }) : t('landing.doula.answerPlain') }} <ContentMark of="answerDelay" />
        </p>
      </div>
    </div>
    <div class="role">
      <div class="fait">
        <h3>{{ t('landing.doula.does') }}</h3>
        <ul>
          <li
            v-for="ligne in role?.yes"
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
            v-for="ligne in role?.no"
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
/* La lumière de sa porte entrouverte traverse le haut de la section. */
.doula { position: relative; z-index: 3; background: linear-gradient(168deg, var(--rose-clair) 0 11rem, transparent 11.1rem), var(--rose-peche); }
.portrait { position: relative; }
.portrait :deep(img) { width: 100%; aspect-ratio: 6 / 5; object-fit: cover; }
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
@media (min-width: 64rem) {
  .presentation { display: grid; grid-template-columns: 7fr 6fr; align-items: start; }
  /* Texte long : le portrait reste à côté. Texte court : il donne la hauteur, le texte se pose en bas. */
  .portrait { position: sticky; top: 0; padding-top: 7rem; }
  .texte { align-self: end; }
  .portrait :deep(img) { aspect-ratio: 1; max-height: 90svh; }
  .texte { padding: 9rem 3rem 4rem 4rem; max-width: 42rem; }
  .role { grid-template-columns: 7fr 4fr; }
  .fait { padding: 4rem 4rem 5rem 3rem; }
  .fait ul { display: grid; grid-template-columns: 1fr 1fr; column-gap: 3rem; }
  .fait-pas { padding: 4rem 3rem 5rem; }
}
</style>
