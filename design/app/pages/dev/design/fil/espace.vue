<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/fil.css'
import '@fontsource-variable/ysabeau'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.index.home'), robots: 'noindex' })

const nav = ['today', 'program', 'plans', 'messages'] as const
const items = ['reply', 'module', 'question'] as const
</script>

<template>
  <div class="dev-design fil">
    <DevMock />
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
        <h1>{{ t('design.home.hello') }}</h1>
        <p>{{ t('design.home.stage') }}</p>
      </header>
      <div class="line">
        <section class="today">
          <p class="when">
            {{ t('design.home.when') }}
          </p>
          <h2>{{ t('design.home.title') }}</h2>
          <p>{{ t('design.home.text') }}</p>
          <a
            class="btn"
            href="#"
          >{{ t('design.home.join') }}</a>
        </section>
        <section class="later">
          <h2>{{ t('design.home.later') }}</h2>
          <ul>
            <li
              v-for="item in items"
              :key="item"
            >
              <a href="#">
                <strong>{{ t(`design.home.${item}`) }}</strong>
                <span>{{ t(`design.home.${item}Text`) }}</span>
              </a>
            </li>
          </ul>
        </section>
      </div>
      <a
        class="alert"
        href="#"
      ><span
        class="icon icon-alert"
        aria-hidden="true"
      />{{ t('design.home.alert') }}</a>
    </main>
  </div>
</template>

<style scoped>
main { padding: 2rem 1.5rem 7.5rem; max-width: 52rem; }
h1 { font-size: 2.75rem; }
/* Le fil de la journée : un nœud plein pour ce soir, des nœuds ouverts pour le reste. */
.line { margin: 2rem 0 1.5rem; border-left: 3px solid var(--safran); padding-left: 1.75rem; }
.line section, .line li { position: relative; }
.line section::before, .line li::before { content: ''; position: absolute; left: calc(-1.75rem - 1.5px); translate: -50% 0; border: 3px solid var(--safran); border-radius: 50%; background: var(--fond); }
.today::before { width: 1.5rem; height: 1.5rem; top: .125rem; background: var(--safran) !important; }
.when { font-weight: 700; color: var(--safran); font-size: 1.3125rem; }
.today h2 { font-size: 2.125rem; margin: .25rem 0 .75rem; }
.today .btn { margin-top: 1.5rem; }
.later { margin-top: 3rem; }
.later::before { display: none; }
.later h2 { font-size: 1.5rem; font-weight: 400; }
.later li { margin-top: .75rem; }
.later li::before { width: .875rem; height: .875rem; top: 1.125rem; }
.later li a { display: grid; align-content: center; padding: .5rem 0; }
.later strong { font-weight: 650; font-size: 1.3125rem; line-height: 1.3; }
.alert { display: inline-flex; align-items: center; gap: .625rem; font-weight: 650; text-decoration: underline; text-underline-offset: 4px; }
nav { position: fixed; z-index: 5; inset: auto 0 0; display: grid; grid-template-columns: repeat(4, 1fr); background: var(--brume); padding-bottom: env(safe-area-inset-bottom); }
nav a { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 4.25rem; font-size: .9375rem; font-weight: 550; line-height: 1.2; border-top: 3px solid transparent; }
nav a[aria-current] { border-color: var(--safran); font-weight: 750; }
@media (min-width: 1024px) {
  nav { position: static; display: flex; gap: 2.5rem; padding: 0 12vw; }
  nav a { flex-direction: row; gap: .5rem; font-size: 1.125rem; border-top: 0; border-bottom: 3px solid transparent; }
  main { margin-left: 12vw; padding: 3.5rem 0 4rem; }
  h1 { font-size: 4rem; }
  .today h2 { font-size: 3rem; }
  .line { padding-left: 3rem; }
  .line section::before, .line li::before { left: calc(-3rem - 1.5px); }
}
</style>
