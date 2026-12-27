<script setup lang="ts">
const { accueil = false } = defineProps<{ accueil?: boolean }>()
const { t } = useI18n()
const espace = useSpacePath()
const base = accueil ? '' : '/'
const { contact, hasArticles, hasDoulas } = useSite()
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
        <h2>{{ t('landing.pied.alertTitle') }}</h2>
        <p>{{ t('landing.pied.alertText') }}</p>
      </div>
      <a
        class="btn"
        href="/signes-alerte"
      >{{ t('landing.pied.alert') }}</a>
    </div>
    <div class="liens">
      <p class="signature">
        <a
          class="logo"
          :href="accueil ? '#contenu' : '/'"
          :aria-label="`${t('home.title')}. ${t('landing.pied.top')}`"
        ><img
          src="/logo/navbar.svg"
          width="2656"
          height="547"
          alt=""
        ></a>{{ t('landing.pied.baseline') }}
        <span class="fictif">{{ t('landing.pied.lea') }}</span>
      </p>
      <nav :aria-label="t('landing.pied.explore')">
        <h3>{{ t('landing.pied.explore') }}</h3>
        <a :href="`${base}#programme`">{{ t('landing.header.program') }}</a>
        <a :href="`${base}#doula`">{{ t('landing.header.doula') }}</a>
        <a :href="`${base}#offres`">{{ t('landing.header.offers') }}</a>
        <a :href="`${base}#questions`">{{ t('landing.header.questions') }}</a>
        <NuxtLink
          v-if="hasDoulas"
          to="/doulas"
        >{{ t('landing.pied.doulas') }}</NuxtLink>
        <NuxtLink
          v-if="hasArticles"
          to="/articles"
        >{{ t('landing.pied.articles') }}</NuxtLink>
      </nav>
      <nav :aria-label="t('landing.pied.space')">
        <h3>{{ t('landing.pied.space') }}</h3>
        <NuxtLink :to="espace ?? '/connexion'">{{ t(espace ? 'landing.header.space' : 'landing.header.login') }}</NuxtLink>
        <NuxtLink to="/reserver">{{ t('landing.header.book') }}</NuxtLink>
      </nav>
      <nav :aria-label="t('landing.pied.legal')">
        <h3>{{ t('landing.pied.legal') }}</h3>
        <NuxtLink to="/mentions-legales">{{ t('landing.pied.mentions') }}</NuxtLink>
        <NuxtLink to="/confidentialite">{{ t('landing.pied.privacy') }}</NuxtLink>
        <NuxtLink to="/conditions-de-vente">{{ t('landing.pied.terms') }}</NuxtLink>
        <NuxtLink to="/charte">{{ t('landing.pied.charter') }}</NuxtLink>
      </nav>
      <div>
        <h3>{{ t('landing.pied.contact') }}</h3>
        <a
          v-if="contact"
          class="courriel"
          :href="`mailto:${contact}`"
        >{{ contact }}</a>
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
.logo img { display: block; width: auto; height: 2.75rem; }
.fictif { display: block; margin-top: .75rem; }
h3 { font-size: 1.0625rem; font-weight: 700; }
nav { display: flex; flex-direction: column; align-items: start; }
nav a, .courriel { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
@media (min-width: 64rem) {
  .alerte { grid-template-columns: auto 1fr auto; align-items: center; gap: 1.5rem; padding: 2rem 3rem; }
  .liens { grid-template-columns: 2.2fr 1fr 1.4fr 1.2fr 1.2fr; padding: 3.5rem 3rem 4rem; }
  .signature { grid-column: auto; max-width: 18em; }
}
</style>
