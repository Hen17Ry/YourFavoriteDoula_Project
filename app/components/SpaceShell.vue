<script setup lang="ts">
/** Cadre d'un espace connecté. Une entrée n'existe que quand sa page existe. Sur téléphone, cinq pour la mère, quatre pour l'équipe : le reste est dans « Plus ». */
const { home, night = false } = defineProps<{ home: '/espace' | '/doula' | '/admin', /** Écran lu la nuit : suit le téléphone ou l'interrupteur. */ night?: boolean }>()
const { light } = useLight()
const { t } = useI18n()
const LINKS = {
  '/espace': [['/programme', 'program'], ['/rendez-vous', 'agenda'], ['/messages', 'messages']],
  '/doula': [['/messages', 'messages'], ['/rendez-vous', 'agenda'], ['/appels', 'calls'], ['/clientes', 'clients'], ['/programme', 'program'], ['/disponibilites', 'hours']],
  '/admin': [['/doulas', 'doulas'], ['/appels', 'calls'], ['/groupes', 'cohorts'], ['/programme', 'program'], ['/ventes', 'sales'], ['/offres', 'offers'], ['/reglages', 'settings'], ['/journal', 'journal']],
} as const
const isMother = home === '/espace'
const links = [['', isMother ? 'today' : 'home'] as const, ...LINKS[home], ['/compte', isMother ? 'short' : 'account'] as const].map(([path, key]) => ({ to: home + path, key }))
// Les cinq de la mère tiennent sous le pouce : rien n'est caché
const first = links.length > 5 ? links.slice(0, 3) : links
const rest = links.slice(first.length)

const { path } = useRoute()
const isInRest = rest.some(({ to }) => path === to || path.startsWith(`${to}/`))
const open = ref(false)
const more = useTemplateRef('more')
function close() {
  if (!open.value) return
  open.value = false
  more.value?.focus()
}
</script>

<template>
  <div
    class="shell"
    :class="night && `light-${light ?? 'auto'}`"
  >
    <header>
      <img
        src="/logo/navbar.svg"
        width="2656"
        height="547"
        :alt="t('home.title')"
      >
      <a
        class="lien alert"
        href="/signes-alerte"
      ><span
        class="icon icon-alert"
        aria-hidden="true"
      />{{ t('site.alert') }}</a>
    </header>
    <nav
      :aria-label="t('space.nav')"
      :class="{ five: first.length === 5 }"
      @keydown.esc="close"
    >
      <NuxtLink
        v-for="link in first"
        :key="link.key"
        :to="link.to"
      ><span
        class="icon"
        :class="`icon-${link.key}`"
        aria-hidden="true"
      />{{ t(`space.${link.key}`) }}</NuxtLink>
      <template v-if="rest.length">
        <button
          ref="more"
          type="button"
          aria-controls="more"
          :aria-expanded="open"
          :class="{ here: isInRest }"
          @click="open = !open"
        >
          <span
            class="icon icon-more"
            aria-hidden="true"
          />{{ t('space.more') }}
        </button>
        <div
          id="more"
          class="rest"
          :class="{ open }"
        >
          <NuxtLink
            v-for="link in rest"
            :key="link.key"
            :to="link.to"
          ><span
            class="icon"
            :class="`icon-${link.key}`"
            aria-hidden="true"
          />{{ t(`space.${link.key}`) }}</NuxtLink>
        </div>
      </template>
    </nav>
    <main>
      <slot />
      <p class="out">
        <LogoutButton :label="t('auth.logout')" />
      </p>
    </main>
  </div>
</template>

<style scoped>
.shell { --creux: var(--rose-peche); --rail-vide: rgb(58 46 74 / .32); --ecran: #3a2e4a; }
/* La nuit est lilas, jamais noire. Mêmes noms de couleurs : tout l'écran suit. Contrastes : docs/design.md. */
.light-night { --craie: #2b2238; --aube: #352a46; --rose-peche: #41345a; --rose-clair: #6a5684; --rose: #8f6f95; --prune: #f3e9f2; --prune-clair: #ffffff; --action: #f4d3dc; --creux: #382d4a; --rail-vide: rgb(243 233 242 / .4); --ecran: #1f182a;
  --beurre: #4a4056; --abricot: #523f52; --brume: #3c4160; --lilas: #4a3e6a; --sauge: #3d4a58; --encre: var(--prune); color: var(--encre); background: var(--craie); min-height: 100dvh; color-scheme: dark; }
.light-night header img { filter: brightness(0) invert(.92); }
.light-night :deep(.room img) { filter: brightness(.72) saturate(.9); }
.light-night :deep(.volets) { filter: brightness(.55); }
@media (prefers-color-scheme: dark) {
  .light-auto { --craie: #2b2238; --aube: #352a46; --rose-peche: #41345a; --rose-clair: #6a5684; --rose: #8f6f95; --prune: #f3e9f2; --prune-clair: #ffffff; --action: #f4d3dc; --creux: #382d4a; --rail-vide: rgb(243 233 242 / .4); --ecran: #1f182a;
    --beurre: #4a4056; --abricot: #523f52; --brume: #3c4160; --lilas: #4a3e6a; --sauge: #3d4a58; --encre: var(--prune); color: var(--encre); background: var(--craie); min-height: 100dvh; color-scheme: dark; }
  .light-auto header img { filter: brightness(0) invert(.92); }
  .light-auto :deep(.room img) { filter: brightness(.72) saturate(.9); }
  .light-auto :deep(.volets) { filter: brightness(.55); }
}
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem 1rem; padding: 1rem 1.25rem 0; }
.alert { gap: .5rem; }
img { display: block; width: auto; height: 2.125rem; }
main { padding: 1.5rem 1.25rem 7rem; }
.out { margin-top: 1.5rem; }
/* En bas sur téléphone, sous le pouce */
nav { position: fixed; z-index: 5; inset: auto 0 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; background: var(--craie); border-top: 4px solid var(--rose-clair); padding-bottom: env(safe-area-inset-bottom); }
/* Cinq mots courts : chacun prend sa place, sans se couper */
nav.five { grid-auto-columns: auto; }
.five a { font-size: .875rem; }
nav :is(a, button) { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .125rem; min-height: 4rem; font: inherit; font-size: .9375rem; font-weight: 500; color: inherit; background: none; border: 0; cursor: pointer; outline-offset: -5px !important; }
.rest { position: absolute; inset: auto 0 100%; display: none; padding: .5rem 0; background: var(--craie); border-top: 4px solid var(--rose); }
.rest.open { display: grid; }
.rest a { flex-direction: row; justify-content: flex-start; gap: .75rem; min-height: 3.5rem; padding-inline: 1.5rem; font-size: 1.0625rem; }
nav :is(a[aria-current], .here) { background: var(--rose-clair); font-weight: 600; }
@media (min-width: 48rem) { header { padding: 2rem 3rem 0; } main { padding: 2rem 3rem 7rem; } }
@media (min-width: 64rem) {
  .shell { display: grid; grid-template: auto 1fr / 16rem minmax(0, 1fr); min-height: 100dvh; }
  header { flex-direction: column; align-items: flex-start; gap: 1rem; padding: 2rem 1.5rem 1rem; background: var(--rose-peche); }
  nav { grid-area: 2 / 1; position: static; display: flex; flex-direction: column; background: var(--rose-peche); border: 0; }
  nav button { display: none; }
  .rest { display: contents; }
  nav a, .five a { flex-direction: row; justify-content: flex-start; gap: .75rem; min-height: 3.5rem; padding-inline: 1.5rem; font-size: 1.0625rem; }
  main { grid-area: 1 / 2 / 3; padding: 2.5rem 3.5rem 3rem; }
}
</style>
