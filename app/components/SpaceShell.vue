<script setup lang="ts">
/** Cadre d'un espace connecté. Une entrée de navigation n'est ajoutée que quand sa page existe : quatre au plus. */
const { home } = defineProps<{ home: '/espace' | '/doula' }>()
const { t } = useI18n()
const links = [
  { to: home, key: 'home', icon: 'today' },
  ...home === '/doula' ? [{ to: '/doula/appels', key: 'calls', icon: 'calls' }, { to: '/doula/disponibilites', key: 'hours', icon: 'hours' }] : [],
  { to: `${home}/compte`, key: 'account', icon: 'account' },
]
</script>

<template>
  <div class="shell">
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
    <nav :aria-label="t('space.nav')">
      <NuxtLink
        v-for="link in links"
        :key="link.key"
        :to="link.to"
      ><span
        class="icon"
        :class="`icon-${link.icon}`"
        aria-hidden="true"
      />{{ t(`space.${link.key}`) }}</NuxtLink>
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
header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .25rem 1rem; padding: 1rem 1.25rem 0; }
.alert { gap: .5rem; }
img { display: block; width: auto; height: 2.125rem; }
main { padding: 1.5rem 1.25rem 7rem; }
.out { margin-top: 1.5rem; }
/* En bas sur téléphone, sous le pouce */
nav { position: fixed; z-index: 5; inset: auto 0 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; background: var(--craie); border-top: 4px solid var(--rose-clair); padding-bottom: env(safe-area-inset-bottom); }
nav a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .125rem; min-height: 4rem; font-size: .9375rem; font-weight: 500; outline-offset: -5px !important; }
nav a[aria-current] { background: var(--rose-clair); font-weight: 600; }
@media (min-width: 48rem) { header { padding: 2rem 3rem 0; } main { padding: 2rem 3rem 7rem; } }
@media (min-width: 64rem) {
  .shell { display: grid; grid-template: auto 1fr / 16rem minmax(0, 1fr); min-height: 100dvh; }
  header { flex-direction: column; align-items: flex-start; gap: 1rem; padding: 2rem 1.5rem 1rem; background: var(--rose-peche); }
  nav { grid-area: 2 / 1; position: static; display: flex; flex-direction: column; background: var(--rose-peche); border: 0; }
  nav a { flex-direction: row; justify-content: flex-start; gap: .75rem; min-height: 3.5rem; padding-inline: 1.5rem; font-size: 1.0625rem; }
  main { grid-area: 1 / 2 / 3; padding: 2.5rem 3.5rem 3rem; }
}
</style>
