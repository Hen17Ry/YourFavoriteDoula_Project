<script setup lang="ts">
import '~/assets/css/facade.css'

definePageMeta({ access: 'public' })
const { t } = useI18n()
const { callMinutes } = useSite()
usePublicPage({ title: () => t('home.seoTitle'), description: () => t('home.description', { n: callMinutes.value }) })
// Seulement ce qui est vrai et visible : le nom, l'adresse, la langue et la description du site.
const site = useState('site-url', () => '')
useHead({
  script: [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', 'name': t('home.title'), 'url': `${site.value}/`, 'inLanguage': 'fr', 'description': t('home.description', { n: callMinutes.value }) }),
  }],
  link: [
    { rel: 'preload', as: 'image', href: '/facade/images/scene-1-haut.webp', media: '(max-aspect-ratio: 19/20)', fetchpriority: 'high' },
    { rel: 'preload', as: 'image', href: '/facade/images/scene-1-large.webp', media: '(min-aspect-ratio: 19/20)', fetchpriority: 'high' },
  ],
})

const page = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const { enScene, qualite } = useRecit3D(page, canvas)
</script>

<template>
  <div>
    <a
      class="evitement"
      href="#contenu"
    >{{ t('landing.header.skip') }}</a>
    <FacadeEntete accueil />
    <main
      id="contenu"
      ref="page"
      class="recit"
      :class="{ 'en-scene': enScene }"
      :data-qualite="qualite"
    >
      <!-- Un seul canvas pour toute la page, derrière les sections de lecture -->
      <div
        class="plateau"
        aria-hidden="true"
      >
        <canvas ref="canvas" />
      </div>
      <div data-bloc>
        <FacadeScene
          :numero="1"
          titre="h1"
        >
          <template #suite>
            <p class="accroche">
              {{ t('landing.recit.nuit.lead') }}
            </p>
            <p class="actions">
              <NuxtLink
                class="btn"
                to="/reserver"
              >{{ t('landing.header.book') }}</NuxtLink>
              <a
                class="lien"
                href="#aide"
              >{{ t('landing.recit.nuit.skip') }}</a>
            </p>
            <p class="petit">
              {{ t('landing.recit.nuit.call', { n: callMinutes }) }}
            </p>
            <p class="defiler">
              {{ t('landing.recit.nuit.scroll') }}
            </p>
          </template>
        </FacadeScene>
        <FacadeScene
          v-for="n in 4"
          :key="n"
          :numero="n + 1"
        />
      </div>
      <FacadeAide />
      <div
        id="programme"
        data-bloc
      >
        <FacadeScene :numero="6" />
      </div>
      <FacadeProgramme />
      <FacadeEtapes />
      <FacadeDoula />
      <FacadeApplication />
      <FacadeGroupe />
      <FacadeOffres />
      <FacadeAvis />
      <FacadeArticles />
      <FacadeQuestions />
      <div
        id="appel"
        data-bloc
      >
        <FacadeScene :numero="7">
          <template #suite>
            <p class="actions">
              <NuxtLink
                class="btn"
                to="/reserver"
              >{{ t('landing.recit.book') }}</NuxtLink>
            </p>
            <p class="petit">
              {{ t('landing.recit.nuit.call', { n: callMinutes }) }}
            </p>
          </template>
        </FacadeScene>
      </div>
    </main>
    <FacadePied accueil />
  </div>
</template>

<style scoped>
.recit { position: relative; isolation: isolate; background: var(--lilas); }
.plateau { display: none; }
.evitement { position: fixed; z-index: 20; top: .5rem; left: .5rem; display: inline-flex; align-items: center; padding: .5rem 1rem; background: var(--prune); color: var(--craie); transform: translateY(-200%); }
.evitement:focus { transform: none; }
/* L'offre, bien séparée de l'histoire : un filet rose, comme un appui de fenêtre */
.accroche { margin-top: 1.75rem; padding-top: 1.5rem; max-width: 27em; background: linear-gradient(var(--rose), var(--rose)) 0 0 / 5rem 5px no-repeat; font-size: clamp(1.125rem, 1rem + .35vw, 1.3125rem); line-height: 1.45; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem 1.5rem; margin-top: 1.5rem; }
.petit { margin-top: .5rem; }
.defiler { display: none; }
#appel .actions { margin-top: 1.75rem; }

/* La page a la même hauteur avant et après le chargement de la 3D. */
@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
  .plateau { display: block; position: sticky; z-index: 1; top: 0; height: 100svh; margin-bottom: -100svh; opacity: 0; transition: opacity .9s; pointer-events: none; }
  .plateau canvas { display: block; width: 100%; height: 100%; }
  .en-scene .plateau { opacity: 1; }
  /* Une goutte de lumière descend le long d'un fil, trois fois, puis s'arrête. */
  .defiler { display: none; align-items: center; gap: .75rem; margin-top: 2rem; font-weight: 600; }
  .defiler::before { content: ''; width: 2px; height: 2.5rem; background: linear-gradient(var(--prune), var(--prune)) no-repeat top / 100% 40%, color-mix(in oklab, var(--prune) 25%, transparent); }
  .defiler::after { content: ''; order: -1; width: 8px; height: 8px; margin-right: -1.125rem; border-radius: 50%; background: var(--prune); transform: translateY(-1rem); animation: goutte 1.8s ease-in-out 1s 3; }
  @media (min-aspect-ratio: 19/20) { .defiler { display: flex; } }
  @keyframes goutte { 0% { transform: translateY(-1rem); } 70%, 100% { transform: translateY(1rem); } }
}
</style>
