<script setup lang="ts">
const { t } = useI18n()
const liens = [
  { cle: 'program', ancre: '#programme' },
  { cle: 'doula', ancre: '#doula' },
  { cle: 'offers', ancre: '#offres' },
  { cle: 'questions', ancre: '#questions' },
] as const
const menu = useTemplateRef<HTMLElement>('menu')

function fermer() {
  menu.value?.hidePopover()
}
</script>

<template>
  <header class="entete">
    <a
      class="marque"
      href="#contenu"
    >{{ t('home.title') }}</a>
    <nav
      class="large"
      :aria-label="t('design.landing.nav')"
    >
      <a
        v-for="lien in liens"
        :key="lien.cle"
        :href="lien.ancre"
      >{{ t(`design.landing.${lien.cle}`) }}</a>
      <NuxtLink to="/dev/design/facade/connexion">{{ t('design.landing.login') }}</NuxtLink>
    </nav>
    <a
      class="btn"
      href="#appel"
    >{{ t('design.landing.bookShort') }}<span class="long">&nbsp;{{ t('design.landing.bookEnd') }}</span></a>
    <button
      class="ouvrir"
      type="button"
      popovertarget="menu"
    >
      {{ t('design.landing.menu') }}
    </button>
    <!-- Popover natif : s'ouvre sans JavaScript, se ferme avec Échap et rend le focus au bouton -->
    <div
      id="menu"
      ref="menu"
      class="menu"
      popover
    >
      <div class="menu-haut">
        <strong>{{ t('home.title') }}</strong>
        <button
          type="button"
          popovertarget="menu"
          popovertargetaction="hide"
        >
          {{ t('design.landing.close') }}
        </button>
      </div>
      <nav :aria-label="t('design.landing.nav')">
        <a
          v-for="lien in liens"
          :key="lien.cle"
          :href="lien.ancre"
          @click="fermer"
        >{{ t(`design.landing.${lien.cle}`) }}</a>
        <NuxtLink to="/dev/design/facade/connexion">{{ t('design.landing.login') }}</NuxtLink>
      </nav>
      <a
        class="btn"
        href="#appel"
        @click="fermer"
      >{{ t('design.landing.book') }}</a>
    </div>
  </header>
</template>

<style scoped>
.entete { position: fixed; z-index: 8; inset: 0 0 auto; display: flex; align-items: center; gap: .5rem; padding: .5rem .75rem .5rem 1.25rem; background: var(--craie); border-bottom: 3px solid var(--lilas); }
.marque { display: inline-flex; align-items: center; margin-right: auto; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; }
.entete > .btn { min-height: 2.75rem; padding: .375rem .875rem; font-size: 1rem; white-space: nowrap; }
.large { display: none; }
.long { display: none; }
.ouvrir, .menu-haut button { min-width: 2.75rem; padding: .375rem .75rem; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
.menu { position: fixed; inset: 0; width: 100%; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: .5rem .75rem 2rem 1.25rem; border: 0; background: var(--lilas); color: var(--encre); overflow: auto; }
.menu:popover-open { display: flex; flex-direction: column; }
.menu-haut { display: flex; justify-content: space-between; align-items: center; min-height: 3.75rem; }
.menu nav { display: grid; margin: auto 0; }
.menu nav a { display: flex; align-items: center; min-height: 4rem; border-bottom: 2px solid var(--lilas-profond); font-size: 1.75rem; font-weight: 600; letter-spacing: -.02em; }
.menu .btn { margin: 1.5rem .5rem 0 0; }
@media (min-width: 40rem) { .long { display: inline; } }
@media (min-width: 64rem) {
  .entete { gap: 1.5rem; padding: .625rem 3rem; }
  .ouvrir { display: none; }
  .large { display: flex; gap: 1.75rem; }
  .large a { display: inline-flex; align-items: center; font-weight: 500; text-decoration: underline transparent; text-underline-offset: 6px; }
  .large a:hover { text-decoration-color: currentColor; }
}
</style>
