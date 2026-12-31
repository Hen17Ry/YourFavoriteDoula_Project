<script setup lang="ts">
/**
 * La seule coque des espaces connectés : menu à gauche sur ordinateur, icônes seules sur tablette, cinq entrées en bas sur
 * téléphone. Le reste s'ouvre avec « Plus ». Une entrée n'existe que quand sa page existe.
 */
type Home = '/espace' | '/doula' | '/admin' | '/relecture'
type Link = [path: string, key: string, icon: string, short?: string]
const { home, night = false, calm = false } = defineProps<{ home: Home, /** Écran lu la nuit : suit le téléphone ou l'interrupteur. */ night?: boolean, /** Sans rose ni logo, même hors pause : la page « Ma situation a changé ». */ calm?: boolean, /** Toute la largeur : éditeur, conversation. */ wide?: boolean }>()
const { light } = useLight()
const { t } = useI18n()
const paused = usePaused()
const isMother = home === '/espace'
const isCalm = computed(() => isMother && (calm || paused.value))

const MENU: Record<Home, { label?: string, links: Link[] }[]> = {
  '/espace': [{ links: [['', 'home', 'house'], ['/programme', 'program', 'path', 'programShort'], ['/rendez-vous', 'agenda', 'calendar', 'agendaShort'], ['/messages', 'messages', 'chat'], ['/carnet', 'notebook', 'notebook', 'notebookShort']] }],
  '/doula': [{ links: [['', 'today', 'today'], ['/agenda', 'schedule', 'calendar'], ['/mamans', 'mothers', 'clients', 'mothersShort'], ['/messages', 'messages', 'chat'], ['/groupes', 'cohorts', 'cohorts'], ['/profil', 'profile', 'profile']] }],
  '/admin': [
    { links: [['', 'todo', 'tray'], ['/recherche', 'search', 'search']] },
    { label: 'people', links: [['/mamans', 'women', 'heart'], ['/doulas', 'team', 'clients'], ['/appels', 'calls', 'phone']] },
    { label: 'offer', links: [['/ventes', 'sales', 'sales'], ['/offres', 'offers', 'offers'], ['/programme', 'steps', 'path', 'programShort'], ['/groupes', 'cohorts', 'cohorts']] },
    { label: 'site', links: [['/contenus', 'contents', 'contents'], ['/emails', 'mails', 'mail']] },
    { label: 'watch', links: [['/service', 'service', 'pulse'], ['/journal', 'journal', 'journal'], ['/reglages', 'settings', 'settings']] },
  ],
  '/relecture': [{ links: [['', 'reviews', 'publication']] }],
}
/** Au pouce, sur téléphone : quatre entrées et « Plus », ou les cinq de la mère. */
const THUMB: Record<Home, string[]> = { '/espace': ['', '/programme', '/rendez-vous', '/messages', '/carnet'], '/doula': ['', '/agenda', '/mamans', '/messages'], '/admin': ['', '/mamans', '/ventes', '/programme'], '/relecture': [''] }
const EXTRA: Record<Home, Link[]> = {
  '/espace': [['/compte', 'account', 'account'], ['/achats', 'purchases', 'purchases'], ['/aide', 'help', 'help']],
  '/doula': [['/programme', 'steps', 'path'], ['/compte', 'account', 'account'], ['/aide', 'help', 'help']],
  '/admin': [['/compte', 'account', 'account'], ['/aide', 'help', 'help']],
  '/relecture': [['/compte', 'account', 'account'], ['/aide', 'help', 'help']],
}
const isShown = ([path]: Link) => !(isMother && paused.value && (path === '/programme' || path === '/aide'))
const { path } = useRoute()
/** Les onglets d'une même page ont leur propre adresse : l'entrée du menu reste allumée. */
const INSIDE: Record<string, string[]> = { '/admin/contenus': ['/admin/avis', '/admin/publication'], '/relecture': ['/relecture/'] }
const OUTSIDE = ['/relecture/compte', '/relecture/aide']
const isInside = (entry: string) => !OUTSIDE.includes(path) && (INSIDE[entry] ?? []).some(start => path.startsWith(start))
const describe = ([to, key, icon, short]: Link) => ({
  key, icon, to: home + to, label: t(`space.${isMother && paused.value && key === 'home' ? 'calmHome' : key}`), short: t(`space.${short ?? key}`),
  on: to === '' ? path === home || isInside(home) : path === home + to || path.startsWith(`${home + to}/`) || isInside(home + to),
})
const groups = computed(() => MENU[home].map(({ label, links }) => ({ label, links: links.filter(isShown).map(describe) })))
const all = computed(() => groups.value.flatMap(({ links }) => links))
const thumb = computed(() => all.value.filter(({ to }) => THUMB[home].includes(to.slice(home.length))))
const extra = computed(() => EXTRA[home].filter(isShown).map(describe))
/** Dans « Plus » : ce que le pouce n'a pas. */
const rest = computed(() => [...all.value.filter(link => !thumb.value.includes(link)), ...extra.value])
const isInRest = computed(() => rest.value.some(({ on }) => on))

// Prénom et nombre à lire : jamais bloquant, la page s'ouvre même s'ils manquent.
const { data: me } = await useFetch('/api/space', { key: 'space', lazy: true, retry: 0 })
const badges: Record<Home, string> = { '/espace': 'messages', '/doula': 'messages', '/admin': 'todo', '/relecture': 'reviews' }
const countFor = (key: string) => key === badges[home] ? me.value?.waiting || 0 : 0

// Page hors connexion et notifications. En développement, il garderait d'anciennes pages.
onMounted(() => {
  if ((isMother || home === '/doula') && !import.meta.dev && /^\/(?:espace|doula)(?:\/|$)/.test(location.pathname)) navigator.serviceWorker?.register('/sw.js', { updateViaCache: 'none' }).catch(() => {})
})

/** Un long menu glisse tout seul : l'entrée ouverte reste visible. */
const rail = useTemplateRef<HTMLElement>('rail')
onMounted(() => {
  if (rail.value?.clientHeight) rail.value.querySelector('.menu .on')?.scrollIntoView({ block: 'nearest' })
})

const open = ref(false)
const more = useTemplateRef('more')
const sheet = useTemplateRef<HTMLElement>('sheet')
async function toggle() {
  open.value = !open.value
  if (!open.value) return
  await nextTick()
  sheet.value?.querySelector('a')?.focus()
}
function close() {
  if (!open.value) return
  open.value = false
  more.value?.focus()
}
/** Le clavier est sorti du menu : il se referme, sans reprendre la touche. */
function leave({ relatedTarget }: FocusEvent) {
  if (relatedTarget && !sheet.value?.contains(relatedTarget as Node) && relatedTarget !== more.value) open.value = false
}
</script>

<template>
  <div
    class="espace shell"
    :class="[night && `light-${light ?? 'auto'}`, { calm: isCalm }]"
  >
    <a
      class="skip"
      href="#contenu"
    >{{ t('space.skip') }}</a>
    <div
      ref="rail"
      class="rail"
    >
      <header>
        <NuxtLink
          class="brand"
          :to="home"
        >
          <!-- Le logo montre une mère et ses enfants : ici, seulement le nom -->
          <strong v-if="isCalm">{{ t('home.title') }}</strong>
          <!-- Les deux images sont toujours chargées : tourner sa tablette sans réseau ne casse pas le logo -->
          <template v-else>
            <img
              class="heart"
              src="/logo/coeur-rose.svg"
              width="40"
              height="40"
              :alt="t('home.title')"
            >
            <img
              class="full"
              src="/logo/navbar.svg"
              width="2656"
              height="547"
              :alt="t('home.title')"
            >
          </template>
        </NuxtLink>
        <a
          v-if="isMother"
          class="urgent"
          :href="isCalm ? '/numeros' : '/signes-alerte'"
        ><span
          class="icon"
          :class="isCalm ? 'icon-phone' : 'icon-alert'"
          aria-hidden="true"
        /><span>{{ t(isCalm ? 'space.numbers' : 'space.urgent') }}</span></a>
        <button
          ref="more"
          type="button"
          class="more"
          :class="{ low: !isMother, on: isInRest }"
          aria-controls="plus"
          :aria-expanded="open"
          @click="toggle"
          @keydown.esc="close"
        >
          <span
            class="icon"
            :class="isMother ? 'icon-account' : 'icon-more'"
            aria-hidden="true"
          />{{ t('space.more') }}
        </button>
      </header>

      <nav
        class="menu"
        :aria-label="t('space.nav')"
      >
        <template
          v-for="group in groups"
          :key="group.label"
        >
          <p v-if="group.label">
            {{ t(`space.${group.label}`) }}
          </p>
          <NuxtLink
            v-for="link in group.links"
            :key="link.key"
            :to="link.to"
            :title="link.label"
            :class="{ on: link.on, thumb: thumb.includes(link) }"
            :aria-current="link.on ? 'page' : undefined"
          ><span
            class="icon"
            :class="`icon-${link.icon}`"
            aria-hidden="true"
          /><span class="long">{{ link.label }}</span><span class="short">{{ link.short }}</span><em v-if="countFor(link.key)">{{ countFor(link.key) }}<span class="cache"> {{ t('space.waiting') }}</span></em></NuxtLink>
        </template>
      </nav>

      <div
        id="plus"
        ref="sheet"
        class="sheet"
        :class="{ open }"
        @keydown.esc="close"
        @focusout="leave"
      >
        <NuxtLink
          v-for="link in rest"
          :key="link.key"
          :to="link.to"
          :title="link.label"
          :class="{ on: link.on, twice: !extra.includes(link) }"
          :aria-current="link.on ? 'page' : undefined"
          @click="open = false"
        ><span
          class="icon"
          :class="`icon-${link.icon}`"
          aria-hidden="true"
        /><span class="long">{{ link.label }}</span></NuxtLink>
        <NuxtLink
          v-if="isMother && !isCalm"
          to="/espace/pause"
          :title="t('space.situation')"
        ><span
          class="icon icon-heart"
          aria-hidden="true"
        /><span class="long">{{ t('space.situation') }}</span></NuxtLink>
        <ProgramLightSwitch v-if="night" />
        <div
          class="me"
        >
          <span
            class="av teinte-lilas"
            aria-hidden="true"
          >{{ me?.firstName.charAt(0).toUpperCase() }}</span>
          <div>
            <strong>{{ me?.firstName }}</strong>
            <LogoutButton :label="t('auth.logout')" />
          </div>
        </div>
      </div>
    </div>
    <button
      v-if="open"
      type="button"
      class="veil"
      tabindex="-1"
      :aria-label="t('ui.close')"
      @click="close"
    />

    <main
      id="contenu"
      tabindex="-1"
      :class="{ wide }"
    >
      <slot />
    </main>
    <UiToast />
  </div>
</template>

<style src="~/assets/css/espaces-icones.css"></style>

<style scoped>
/* La nuit est lilas, jamais noire. Mêmes noms de couleurs : tout l'écran suit. Contrastes : docs/design.md. */
.light-night { --craie: #2b2238; --fond: #2b2238; --aube: #352a46; --voile: #352a46; --survol: #41345a; --trait: #4a3e5c; --gris: #cbbccf; --bord: #a893b5; --bord-doux: #7d6a8c; --alerte: #ffb9c6; --rose-peche: #41345a; --rose-clair: #6a5684; --rose: #8f6f95; --prune: #f3e9f2; --prune-clair: #ffffff; --action: #f4d3dc; --creux: #382d4a; --rail-vide: rgb(243 233 242 / .4); --ecran: #1f182a;
  --beurre: #4a4056; --abricot: #523f52; --brume: #3c4160; --lilas: #4a3e6a; --sauge: #3d4a58; --encre: var(--prune); color-scheme: dark; }
.light-night .brand img { filter: brightness(0) invert(.92); }
.light-night :deep(.room img) { filter: brightness(.72) saturate(.9); }
.light-night :deep(.volets) { filter: brightness(.55); }
@media (prefers-color-scheme: dark) {
  .light-auto { --craie: #2b2238; --fond: #2b2238; --aube: #352a46; --voile: #352a46; --survol: #41345a; --trait: #4a3e5c; --gris: #cbbccf; --bord: #a893b5; --bord-doux: #7d6a8c; --alerte: #ffb9c6; --rose-peche: #41345a; --rose-clair: #6a5684; --rose: #8f6f95; --prune: #f3e9f2; --prune-clair: #ffffff; --action: #f4d3dc; --creux: #382d4a; --rail-vide: rgb(243 233 242 / .4); --ecran: #1f182a;
    --beurre: #4a4056; --abricot: #523f52; --brume: #3c4160; --lilas: #4a3e6a; --sauge: #3d4a58; --encre: var(--prune); color-scheme: dark; }
  .light-auto .brand img { filter: brightness(0) invert(.92); }
  .light-auto :deep(.room img) { filter: brightness(.72) saturate(.9); }
  .light-auto :deep(.volets) { filter: brightness(.55); }
}
.skip { position: absolute; z-index: 30; left: .5rem; top: -6rem; display: inline-flex; align-items: center; padding: 0 1rem; border-radius: 0 0 12px 12px; background: var(--action); color: var(--craie); font-weight: 600; }
.skip:focus { top: 0; }
.shell { position: relative; }
.rail { display: contents; }
main { outline: none; padding: 1.375rem var(--marge) 7.5rem; }
header { display: flex; align-items: center; gap: .25rem; padding: .5rem .625rem .5rem var(--marge); }
.brand { display: flex; align-items: center; min-width: 0; margin-right: auto; color: inherit; text-decoration: none; }
.brand img { display: block; width: auto; height: 2rem; }
.brand .heart { display: none; }
.brand strong { font-size: 1.125rem; font-weight: 600; }
.urgent, .more { display: grid; place-items: center; align-content: center; gap: .0625rem; min-width: 3.25rem; min-height: 3rem; padding: 0 .375rem; border: 0; border-radius: 12px; font: inherit; font-size: .75rem; font-weight: 500; line-height: 1.1; color: inherit; background: none; text-decoration: none; cursor: pointer; }
:is(.urgent, .more):hover { background: var(--survol); }
.menu a, .sheet a { color: var(--gris); text-decoration: none; font-weight: 500; }
:is(.menu, .sheet) a.on { color: var(--encre); font-weight: 600; }
em { font-style: normal; font-weight: 600; font-size: .75rem; line-height: 1.125rem; min-width: 1.125rem; padding: 0 .3125rem; border-radius: 10px; text-align: center; background: var(--action); color: var(--craie); }
.veil { position: fixed; z-index: 6; inset: 0; border: 0; background: rgb(58 46 74 / .3); }

/* Très petit écran : le nom rétrécit, l'aide urgente reste entière. */
@media (max-width: 22.99rem) {
  .brand img { height: 1.625rem; }
  .brand strong { font-size: .9375rem; }
  .menu .short { font-size: .625rem; }
  .urgent, .more { min-width: 2.75rem; padding-inline: .125rem; text-align: center; }
}
/* Téléphone : cinq entrées sous le pouce, « Plus » s'ouvre au-dessus d'elles. */
@media (max-width: 47.99rem) {
  .menu { position: fixed; z-index: 5; inset: auto 0 0; display: flex; padding: .375rem .25rem calc(.5rem + env(safe-area-inset-bottom)); background: var(--fond); border-top: 1px solid var(--trait); }
  .menu p, .menu a:not(.thumb), .menu .long { display: none; }
  .menu a { position: relative; flex: 1 1 0; min-width: 0; display: grid; justify-items: center; align-content: center; gap: .125rem; min-height: 3.25rem; border-radius: 12px; font-size: .75rem; line-height: 1.2; }
  .menu .icon { width: 1.5rem; height: 1.5rem; }
  .short { white-space: nowrap; }
  .menu a { isolation: isolate; }
  .menu a.on::before { content: ''; position: absolute; z-index: -1; top: .1875rem; left: 50%; width: 3rem; height: 1.75rem; border-radius: 14px; background: var(--rose-peche); transform: translateX(-50%); }
  .menu em { position: absolute; top: 0; left: calc(50% + .5rem); }
  /* La mère a déjà ses cinq entrées : son « Plus » est en haut, à côté de l'aide urgente. */
  .more.low { position: fixed; z-index: 6; right: .25rem; bottom: calc(.5rem + env(safe-area-inset-bottom)); width: calc((100vw - .5rem) / var(--n, 5)); min-height: 3.25rem; color: var(--gris); }
  .more.low.on { color: var(--encre); font-weight: 600; }
  .shell:has(.more.low) .menu { padding-right: calc((100vw - .5rem) / 5 + .25rem); }
  .sheet { position: fixed; z-index: 7; inset: auto 0 0; display: none; max-height: 80dvh; overflow: auto; padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom)); background: var(--fond); border-radius: 24px 24px 0 0; }
  .sheet.open { display: grid; }
  .sheet a { display: flex; align-items: center; gap: .875rem; min-height: 3rem; padding: 0 .625rem; border-radius: 12px; }
  .sheet a.on { background: var(--rose-peche); }
}
.me { display: flex; align-items: center; gap: .625rem; margin-top: .5rem; padding: .875rem .625rem 0; border-top: 1px solid var(--trait); }
.me > div { min-width: 0; }
.me strong { display: block; font-weight: 600; overflow-wrap: anywhere; }
.me :deep(.lien) { font-size: .875rem; font-weight: 500; color: var(--gris); }

/* Tablette : une colonne d'icônes, avec leur nom au survol et au lecteur d'écran. */
@media (min-width: 48rem) {
  .shell { display: grid; grid-template-columns: 5.25rem minmax(0, 1fr); background: linear-gradient(90deg, var(--voile) 5.25rem, var(--fond) 5.25rem) var(--fond); }
  .more, .veil { display: none; }
  .rail { position: sticky; top: 0; display: flex; flex-direction: column; height: 100dvh; overflow-y: auto; scrollbar-width: thin; }
  .rail > * { flex: none; }
  header { flex-direction: column; gap: .5rem; padding: 1.25rem .625rem .5rem; }
  .brand { margin: 0; min-height: 2.75rem; }
  .brand img { height: 2.5rem; }
  .calm .brand strong { font-size: .6875rem; text-align: center; overflow-wrap: anywhere; }
  .menu { display: grid; align-content: start; justify-items: center; gap: .125rem; padding: .25rem .625rem; }
  .sheet { margin-top: auto; display: grid; justify-items: center; gap: .125rem; padding: .5rem .625rem 1.25rem; }
  .menu p, .short, .sheet .twice { display: none; }
  :is(.menu, .sheet) .long { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  :is(.menu, .sheet) a { position: relative; display: flex; align-items: center; justify-content: center; gap: .75rem; width: 3.25rem; min-height: 2.75rem; border-radius: 12px; }
  :is(.menu, .sheet) a:hover { background: var(--survol); }
  :is(.menu, .sheet) a.on { background: var(--rose-peche); }
  .menu em { position: absolute; top: 0; right: 0; }
  .me { flex-direction: column; margin-top: .25rem; padding: .75rem 0 0; }
  .me strong { display: none; }
  .me :deep(.lien) { width: 4rem; font-size: .75rem; line-height: 1.2; text-align: center; justify-content: center; }
  main { width: 100%; max-width: 77.5rem; padding: 2.25rem var(--marge) 3.5rem; }
  main.wide { max-width: none; }
}
@media (min-width: 48rem) and (max-width: 67.49rem) {
  .brand .heart { display: block; }
  .brand .full { display: none; }
}
/* Assez de hauteur : seul le menu glisse, « Mon compte » et la déconnexion restent en bas. */
@media (min-width: 48rem) and (min-height: 44rem) {
  .rail { overflow: hidden; }
  .menu { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: thin;
    /* Une ombre douce en haut et en bas : la liste continue. Elle disparaît au bout. */
    background: linear-gradient(var(--voile) 40%, transparent) top / 100% 3rem, linear-gradient(transparent, var(--voile) 60%) bottom / 100% 3rem,
      linear-gradient(var(--rose-clair), transparent) top / 100% .75rem, linear-gradient(transparent, var(--rose-clair)) bottom / 100% .75rem;
    background-repeat: no-repeat; background-attachment: local, local, scroll, scroll; }
  .sheet { border-top: 1px solid var(--trait); }
}
@media (min-width: 67.5rem) {
  .shell { grid-template-columns: 15.5rem minmax(0, 1fr); background: linear-gradient(90deg, var(--voile) 15.5rem, var(--fond) 15.5rem) var(--fond); }
  header { align-items: stretch; padding: 1.375rem .875rem .25rem; }
  .brand { padding-left: .5rem; }
  .brand img { height: 2.125rem; }
  .calm .brand strong { font-size: 1.125rem; text-align: left; }
  .urgent { display: flex; justify-content: flex-start; gap: .75rem; min-height: 2.75rem; padding: 0 .75rem; font-size: 1rem; }
  .menu, .sheet { justify-items: stretch; padding-inline: .875rem; }
  .menu p { display: block; padding: 1rem .75rem .25rem; font-size: .8125rem; color: var(--gris); }
  :is(.menu, .sheet) .long { position: static; width: auto; height: auto; clip-path: none; }
  :is(.menu, .sheet) a { justify-content: flex-start; width: 100%; padding: 0 .75rem; }
  .menu .icon, .sheet .icon, .urgent .icon { width: 1.375rem; height: 1.375rem; }
  .menu em { position: static; margin-left: auto; font-size: .8125rem; line-height: 1.375rem; min-width: 1.375rem; }
  .me { flex-direction: row; padding: .875rem .625rem 0; }
  .me strong { display: block; }
  .me :deep(.lien) { width: auto; font-size: .875rem; justify-content: flex-start; }
}
</style>
