<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <footer
    id="pied"
    class="pied"
  >
    <div class="alerte">
      <span
        class="icon icon-alert"
        aria-hidden="true"
      />
      <div>
        <h2>{{ t('design.pied.alertTitle') }}</h2>
        <p>{{ t('design.pied.alertText') }}</p>
      </div>
      <a
        class="btn"
        href="#"
      >{{ t('design.pied.alert') }}</a>
    </div>
    <div class="liens">
      <p class="signature">
        <a
          class="logo"
          href="#contenu"
          :aria-label="`${t('home.title')}. ${t('design.pied.top')}`"
        ><img
          src="/logo/navbar.svg"
          width="2655"
          height="672"
          alt=""
        ></a>{{ t('design.pied.baseline') }}
        <span class="fictif">{{ t('design.pied.lea') }}</span>
      </p>
      <nav :aria-label="t('design.pied.explore')">
        <h3>{{ t('design.pied.explore') }}</h3>
        <a href="#programme">{{ t('design.landing.program') }}</a>
        <a href="#doula">{{ t('design.landing.doula') }}</a>
        <a href="#offres">{{ t('design.landing.offers') }}</a>
        <a href="#questions">{{ t('design.landing.questions') }}</a>
      </nav>
      <nav :aria-label="t('design.pied.space')">
        <h3>{{ t('design.pied.space') }}</h3>
        <NuxtLink to="/dev/design/facade/connexion">{{ t('design.landing.login') }}</NuxtLink>
        <a href="#appel">{{ t('design.landing.book') }}</a>
      </nav>
      <nav :aria-label="t('design.pied.legal')">
        <h3>{{ t('design.pied.legal') }}</h3>
        <a href="#">{{ t('design.pied.mentions') }}</a>
        <a href="#">{{ t('design.pied.privacy') }}</a>
        <a href="#">{{ t('design.pied.terms') }}</a>
      </nav>
      <div>
        <h3>{{ t('design.pied.contact') }}</h3>
        <p>{{ t('design.pied.contactText') }}</p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
/* Le trottoir : sa bordure de pierre, puis des dalles claires. */
.pied { position: relative; z-index: 3; border-top: 14px solid var(--rose-clair); background: linear-gradient(90deg, rgb(58 46 74 / .05) 2px, transparent 0) 0 0 / 9rem 100%, var(--rose-peche); }
.alerte { display: grid; gap: 1rem; padding: 2rem 1.25rem; background: var(--craie); }
.alerte h2 { font-size: 1.5rem; }
.alerte p { margin-top: .375rem; }
.alerte .icon { width: 2rem; height: 2rem; }
.liens { display: grid; grid-template-columns: 1fr 1fr; gap: 2rem 1.25rem; padding: 2.5rem 1.25rem 3rem; }
.signature { grid-column: 1 / -1; }
.logo { display: flex; align-items: center; width: fit-content; margin-bottom: .5rem; }
.logo img { display: block; width: auto; height: 3.25rem; }
.fictif { display: block; margin-top: .75rem; }
h3 { font-size: 1.0625rem; font-weight: 700; }
nav { display: flex; flex-direction: column; align-items: start; }
nav a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
@media (min-width: 64rem) {
  .alerte { grid-template-columns: auto 1fr auto; align-items: center; gap: 1.5rem; padding: 2rem 3rem; }
  .liens { grid-template-columns: 2.2fr 1fr 1.4fr 1.2fr 1.2fr; padding: 3.5rem 3rem 4rem; }
  .signature { grid-column: auto; max-width: 18em; }
}
</style>
