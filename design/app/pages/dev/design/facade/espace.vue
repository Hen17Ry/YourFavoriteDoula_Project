<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

const { t } = useI18n()
useMaquette(() => t('design.index.home'))

const nav = ['today', 'program', 'plans', 'messages'] as const
// Fenêtre allumée : quelque chose de nouveau l'attend.
const items = [
  { key: 'reply', lit: true },
  { key: 'module', lit: false },
  { key: 'question', lit: false },
] as const
</script>

<template>
  <div class="dev-design facade">
    <DevMock />
    <div class="shell">
      <nav :aria-label="t('design.nav.label')">
        <a
          v-for="(item, index) in nav"
          :key="item"
          href="#"
          :aria-current="index === 0 ? 'page' : undefined"
        ><span
          class="icon"
          :class="`icon-${item}`"
          aria-hidden="true"
        />{{ t(`design.nav.${item}`) }}</a>
      </nav>
      <main>
        <header>
          <img
            class="logo"
            src="/logo/navbar.svg"
            width="2655"
            height="672"
            :alt="t('home.title')"
          >
          <h1>{{ t('design.home.hello') }}</h1>
          <p>{{ t('design.home.stage') }}</p>
        </header>
        <section class="today">
          <div>
            <p class="when">
              {{ t('design.home.when') }}
            </p>
            <h2>{{ t('design.home.title') }}</h2>
            <p>{{ t('design.home.text') }}</p>
            <a
              class="btn"
              href="#"
            >{{ t('design.home.join') }}</a>
          </div>
        </section>
        <section class="later">
          <h2>{{ t('design.home.later') }}</h2>
          <ul>
            <li
              v-for="item in items"
              :key="item.key"
            >
              <a href="#">
                <span
                  class="pane"
                  :class="{ lit: item.lit }"
                  aria-hidden="true"
                />
                <span>
                  <strong>{{ t(`design.home.${item.key}`) }}</strong>
                  <span class="detail">{{ t(`design.home.${item.key}Text`) }}</span>
                </span>
                <em v-if="item.lit">{{ t('design.home.new') }}</em>
              </a>
            </li>
          </ul>
        </section>
        <a
          class="alert"
          href="#"
        ><span
          class="icon icon-alert"
          aria-hidden="true"
        />{{ t('design.home.alert') }}</a>
      </main>
    </div>
  </div>
</template>

<style scoped>
main { padding: 1.75rem 1.25rem 7rem; }
.logo { display: block; width: auto; height: 2.5rem; margin-bottom: 1.5rem; }
h1 { font-size: 2rem; }
.today { margin-top: 1.5rem; background: var(--rose-clair); padding: 12px 12px 0; border-bottom: 12px solid var(--rose); }
.today > div { background: linear-gradient(var(--aube), var(--craie) 60%); padding: 1.75rem 1.25rem; }
.when { font-weight: 600; font-size: 1.1875rem; }
.today h2 { margin: .375rem 0 .75rem; font-size: 1.75rem; }
.today .btn { width: 100%; margin-top: 1.5rem; }
.later { margin-top: 2.5rem; }
.later h2 { font-size: 1.25rem; }
.later li { border-bottom: 2px solid var(--rose-clair); }
.later li a { display: flex; align-items: center; gap: 1rem; padding: 1rem 0; }
.later strong { display: block; font-weight: 600; font-size: 1.125rem; line-height: 1.3; }
.later em { margin-left: auto; font-style: normal; font-weight: 600; font-size: .9375rem; }
.pane { flex: none; width: 2rem; height: 2.75rem; border: 3px solid var(--action); background: linear-gradient(var(--action), var(--action)) center / 3px 100% no-repeat, var(--lilas); }
.pane.lit { background-color: #ffd98a; }
.alert { display: inline-flex; align-items: center; gap: .625rem; margin-top: 1.75rem; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
nav { position: fixed; z-index: 5; inset: auto 0 0; display: grid; grid-template-columns: repeat(4, 1fr); background: var(--craie); border-top: 4px solid var(--rose-clair); color: var(--encre); padding-bottom: env(safe-area-inset-bottom); }
nav a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .125rem; min-height: 4rem; font-size: .875rem; font-weight: 500; outline-offset: -4px !important; }
nav a[aria-current] { background: var(--rose-clair); font-weight: 600; }
@media (min-width: 1024px) {
  .shell { display: grid; grid-template-columns: 15rem 1fr; min-height: calc(100dvh - 2.75rem); }
  nav { position: static; display: flex; flex-direction: column; padding: 2rem 0; background: var(--rose-peche); border: 0; }
  nav a { flex-direction: row; justify-content: flex-start; gap: .75rem; min-height: 3.5rem; padding-inline: 1.5rem; font-size: 1.0625rem; }
  main { padding: 3rem 4rem; display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); column-gap: 4rem; align-content: start; max-width: 80rem; }
  header { grid-column: 1 / -1; }
  h1 { font-size: 2.75rem; }
  .today > div { padding: 3rem 2.5rem; }
  .today h2 { font-size: 2.25rem; }
  .today .btn { width: auto; }
  .later { margin-top: 1.5rem; }
}
@media (min-width: 768px) and (max-width: 1023px) { main { padding-inline: 3rem; } .today > div { padding: 2.5rem; } .today .btn { width: auto; } }
</style>
