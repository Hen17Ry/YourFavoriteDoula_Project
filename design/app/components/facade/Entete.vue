<script setup lang="ts">
type Ciel = 'haut' | 'nuit' | 'aube' | 'craie'
/**
 * La navbar, en deux versions : `a`, la corniche ; `b`, le linteau. `fige` montre un seul état, pour la
 * page de comparaison.
 */
const { version = 'a', fige } = defineProps<{ version?: 'a' | 'b', fige?: Ciel }>()
const { t } = useI18n()
const liens = [
  { cle: 'program', ancre: '#programme', sections: ['programme', 'modules', 'etapes'] },
  { cle: 'doula', ancre: '#doula', sections: ['doula'] },
  { cle: 'offers', ancre: '#offres', sections: ['offres'] },
  { cle: 'questions', ancre: '#questions', sections: ['questions'] },
] as const

const defilement = ref<Ciel>('haut')
const actif = ref<string>()
const ciel = computed(() => fige ?? defilement.value)
const visible = computed(() => fige ? (fige === 'craie' ? 'doula' : fige === 'aube' ? 'program' : undefined) : actif.value)

const menu = useTemplateRef<HTMLDialogElement>('menu')
const ouvrir = () => menu.value?.open || menu.value?.showModal()
const fermer = () => menu.value?.close()

onMounted(() => {
  if (fige) return
  // Ce qui passe sous la navbar décide de sa couleur ; ce qui est au milieu de l'écran, du lien allumé
  const dessous = new Set<Element>()
  const teinter = () => {
    const scene = [...dessous].at(-1) as HTMLElement | undefined
    defilement.value = window.scrollY < 24 ? 'haut' : (scene?.dataset.ciel as Ciel | undefined) ?? 'craie'
  }
  const haut = new IntersectionObserver((entrees) => {
    for (const e of entrees) {
      if (e.isIntersecting) dessous.add(e.target)
      else dessous.delete(e.target)
    }
    teinter()
  }, { rootMargin: '-40px 0px -94% 0px' })
  const lues = new Set<string>()
  const milieu = new IntersectionObserver((entrees) => {
    for (const e of entrees) {
      if (e.isIntersecting) lues.add(e.target.id)
      else lues.delete(e.target.id)
    }
    actif.value = liens.find(l => l.sections.some(id => lues.has(id)))?.cle
  }, { rootMargin: '-50% 0px -49% 0px' })
  document.querySelectorAll('[data-ciel]:not(header)').forEach(e => haut.observe(e))
  document.querySelectorAll('main > [id]').forEach(e => milieu.observe(e))
  window.addEventListener('scroll', teinter, { passive: true })
  teinter()
  onBeforeUnmount(() => {
    haut.disconnect()
    milieu.disconnect()
    window.removeEventListener('scroll', teinter)
  })
})
</script>

<template>
  <header
    class="entete"
    :class="[`version-${version}`, { fige }]"
    :data-teinte="ciel"
  >
    <div class="barre">
      <a
        class="marque"
        href="#contenu"
      ><img
        src="/logo/navbar.svg"
        width="2655"
        height="672"
        :alt="t('home.title')"
      ></a>
      <nav
        class="large"
        :aria-label="t('design.landing.nav')"
      >
        <a
          v-for="lien in liens"
          :key="lien.cle"
          :href="lien.ancre"
          :aria-current="visible === lien.cle ? 'true' : undefined"
        ><span
          class="lucarne"
          aria-hidden="true"
        />{{ t(`design.landing.${lien.cle}`) }}</a>
      </nav>
      <NuxtLink
        class="connexion"
        to="/dev/design/facade/connexion"
      >{{ t('design.landing.login') }}</NuxtLink>
      <a
        class="btn"
        href="#appel"
      ><span class="long">{{ t('design.landing.bookShort') }}</span><span class="court">{{ t('design.landing.bookMobile') }}</span></a>
      <button
        class="ouvrir"
        type="button"
        aria-haspopup="dialog"
        commandfor="menu-facade"
        command="show-modal"
        @click="ouvrir"
      >
        {{ t('design.landing.menu') }}
      </button>
    </div>
    <!-- Dialogue natif, ouvert par le HTML même avant le JavaScript : le focus reste dedans, Échap le ferme et rend le focus au bouton -->
    <dialog
      v-if="!fige"
      id="menu-facade"
      ref="menu"
      class="menu"
      :aria-label="t('design.landing.menu')"
      data-lenis-prevent
    >
      <span
        class="volet"
        aria-hidden="true"
      /><span
        class="volet droit"
        aria-hidden="true"
      />
      <div class="dedans">
        <div class="menu-haut">
          <img
            src="/logo/navbar.svg"
            width="2655"
            height="672"
            alt=""
          >
          <button
            type="button"
            commandfor="menu-facade"
            command="close"
            @click="fermer"
          >
            {{ t('design.landing.close') }}
          </button>
        </div>
        <nav :aria-label="t('design.landing.nav')">
          <a
            v-for="lien in liens"
            :key="lien.cle"
            :href="lien.ancre"
            :aria-current="visible === lien.cle ? 'true' : undefined"
            @click="fermer"
          ><span
            class="lucarne"
            aria-hidden="true"
          />{{ t(`design.landing.${lien.cle}`) }}</a>
          <NuxtLink to="/dev/design/facade/connexion"><span
            class="lucarne"
            aria-hidden="true"
          />{{ t('design.landing.login') }}</NuxtLink>
        </nav>
        <a
          class="btn"
          href="#appel"
          @click="fermer"
        >{{ t('design.landing.book') }}</a>
      </div>
    </dialog>
  </header>
</template>

<style scoped>
/* Posée dans le ciel en haut de page, puis de la même pierre que l'immeuble. Toujours opaque : aucun effet verre. */
.entete { --pierre: var(--craie); --moulure: var(--rose-clair); position: fixed; z-index: 8; inset: 0 0 auto; container-type: inline-size; pointer-events: none; }
.entete.fige { position: relative; }
[data-teinte='nuit'] { --pierre: var(--lilas); --moulure: var(--lilas-profond); }
[data-teinte='aube'] { --pierre: var(--rose-peche); --moulure: var(--rose); }
.barre { position: relative; display: flex; align-items: center; gap: .375rem; padding: .5rem .5rem .375rem 1.25rem; pointer-events: auto; transition: padding .3s; }
/* Le fond et la moulure apparaissent ensemble, derrière le contenu */
.barre::before, .barre::after { content: ''; position: absolute; z-index: -1; pointer-events: none; transition: opacity .25s, background-color .5s; }
.barre::before { inset: 0; background: var(--pierre); }
[data-teinte='haut'] .barre::before, [data-teinte='haut'] .barre::after { opacity: 0; }
/* A. La corniche : un bandeau, puis ses modillons */
.version-a .barre::after { inset: 100% 0 auto; height: 11px; background-color: var(--moulure); mask: linear-gradient(#000 0 0) 0 0 / 100% 4px no-repeat, linear-gradient(90deg, #000 12px, transparent 0) 6px 4px / 26px 7px repeat-x; }
/* B. Le linteau : une pierre au centre, plus large que son appui */
.version-b .barre { width: min(100% - 1.5rem, 78rem); margin: .5rem auto 0; }
.version-b .barre::before { clip-path: polygon(0 0, 100% 0, calc(100% - 10px) 100%, 10px 100%); inset: 0 -4px; }
.version-b .barre::after { inset: 100% 2px auto; height: 6px; background-color: var(--moulure); }

.marque { display: inline-flex; align-items: center; margin-right: auto; }
.marque img, .menu-haut img { display: block; width: auto; height: 2.125rem; }
.entete .barre .btn { min-height: 2.75rem; margin-bottom: 7px; padding: .5rem 1rem .25rem; font-size: 1.0625rem; white-space: nowrap; border-radius: 50% 50% 0 0 / .55rem .55rem 0 0; }
.entete .barre .btn::after { inset: auto -4px -6px; height: 4px; }
.long, .large, .connexion { display: none; }
.ouvrir, .menu-haut button { min-width: 2.75rem; padding: .375rem .75rem; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
/* La petite fenêtre : allumée pour la section qu'on lit */
.lucarne { flex: none; width: 11px; height: 15px; border: 2px solid var(--prune); border-radius: 50% 50% 0 0 / 4px 4px 0 0; background: linear-gradient(var(--prune), var(--prune)) 50% / 1.5px 100% no-repeat; opacity: 0; transition: opacity .25s, background-color .25s; }
[aria-current] > .lucarne { opacity: 1; background-color: #ffd98a; }

@container (min-width: 40rem) {
  .barre { padding-left: 2rem; padding-right: 1.25rem; }
  .long { display: inline; }
  .court { display: none; }
}
@container (min-width: 64rem) {
  .barre { gap: 1.25rem; padding: .375rem 3.5rem .25rem; }
  [data-teinte='haut'] .barre { padding-block: 1.125rem .75rem; }
  .version-b .barre { padding-inline: 2rem; }
  .marque { flex: 1; margin: 0; }
  .ouvrir { display: none; }
  .large { display: flex; gap: 1.25rem; }
  .large a, .connexion { display: inline-flex; align-items: center; gap: .5rem; font-size: 1.0625rem; font-weight: 500; text-decoration: underline transparent; text-underline-offset: 6px; }
  .large a { margin-left: -1rem; }
  .large a[aria-current] { font-weight: 600; }
  :is(.large a, .connexion):hover { text-decoration-color: currentColor; }
  .connexion { flex: 1; justify-content: end; margin-right: .5rem; }
  .marque img { height: 2.5rem; transition: height .3s; }
  [data-teinte='haut'] .marque img { height: 3rem; }
}

/* Le menu : deux volets qui se referment sur l'écran */
.menu { position: fixed; inset: 0; width: 100%; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: none; color: var(--encre); overflow: hidden; pointer-events: auto; perspective: 1400px; }
.menu::backdrop { background: none; }
.volet { position: absolute; inset: 0 50% 0 0; background: repeating-linear-gradient(transparent 0 20px, rgb(236 147 171 / .55) 20px 22px) 14px 14px / calc(100% - 28px) calc(100% - 28px) no-repeat, var(--rose-clair); border-right: 1px solid var(--rose); transform-origin: 0 50%; }
.volet.droit { inset: 0 0 0 50%; border: 0; border-left: 1px solid var(--rose); transform-origin: 100% 50%; }
.dedans { position: relative; display: flex; flex-direction: column; height: 100%; padding: .5rem .5rem 2rem 1.25rem; overflow: auto; }
.menu-haut { display: flex; justify-content: space-between; align-items: center; min-height: 3.75rem; padding-left: .25rem; margin-left: -.25rem; }
.menu-haut button { background: var(--rose-clair); }
.menu-haut img { background: var(--rose-clair); box-shadow: 0 0 0 6px var(--rose-clair); }
.menu nav { display: grid; margin: auto .75rem auto 0; padding: .5rem 1.25rem; background: var(--craie); }
.menu nav a { display: flex; align-items: center; gap: .75rem; min-height: 4rem; border-bottom: 2px solid var(--rose-peche); font-size: 1.625rem; font-weight: 600; letter-spacing: -.02em; }
.menu nav a:last-child { border: 0; }
.menu nav .lucarne { width: 16px; height: 22px; opacity: 1; }
.menu .btn { margin: 1.5rem 1.125rem 9px .375rem; }

@media (scripting: none) { [data-teinte='haut'] .barre::before, [data-teinte='haut'] .barre::after { opacity: 1; } }
@media (prefers-reduced-motion: no-preference) {
  .menu { transition: display .45s allow-discrete, overlay .45s allow-discrete; }
  .volet { transform: rotateY(-88deg); transition: transform .42s cubic-bezier(.3, .7, .3, 1); }
  .volet.droit { transform: rotateY(88deg); }
  .dedans { opacity: 0; transition: opacity .15s; }
  .menu[open] .volet { transform: none; }
  .menu[open] .dedans { opacity: 1; transition: opacity .25s .28s; }
  @starting-style {
    .menu[open] .volet { transform: rotateY(-88deg); }
    .menu[open] .volet.droit { transform: rotateY(88deg); }
    .menu[open] .dedans { opacity: 0; }
  }
}
@media (prefers-reduced-motion: reduce) { .entete * { transition: none !important; } }
</style>

<style>
html:has(dialog[open]) { overflow: hidden; }
</style>
