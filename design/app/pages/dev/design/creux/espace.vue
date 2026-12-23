<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/creux.css'
import '@fontsource-variable/figtree'
import '@fontsource/young-serif'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.index.home'), robots: 'noindex' })

const nav = ['today', 'program', 'plans', 'messages'] as const
</script>

<template>
  <div class="dev-design creux">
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
      <section class="today">
        <header>
          <h1>{{ t('design.home.hello') }}</h1>
          <p>{{ t('design.home.stage') }}</p>
        </header>
        <div class="session">
          <p class="when">
            {{ t('design.home.when') }}
          </p>
          <h2>{{ t('design.home.title') }}</h2>
          <p>{{ t('design.home.text') }}</p>
          <a
            class="btn"
            href="#"
          >{{ t('design.home.join') }}</a>
          <CreuxFigure class="figure" />
        </div>
      </section>
      <section class="later">
        <h2>{{ t('design.home.later') }}</h2>
        <a
          class="reply"
          href="#"
        >
          <strong>{{ t('design.home.reply') }}</strong>
          <span>{{ t('design.home.replyText') }}</span>
        </a>
        <a
          class="module"
          href="#"
        >
          <strong>{{ t('design.home.module') }}</strong>
          <span>{{ t('design.home.moduleText') }}</span>
        </a>
        <a
          class="question"
          href="#"
        >
          <strong>{{ t('design.home.question') }}</strong>
          <span>{{ t('design.home.questionText') }}</span>
        </a>
        <a
          class="alert"
          href="#"
        ><span
          class="icon icon-alert"
          aria-hidden="true"
        />{{ t('design.home.alert') }}</a>
      </section>
    </main>
  </div>
</template>

<style scoped>
main { padding-bottom: 7rem; }
/* La grande forme abricot tient la séance du jour dans son creux. */
.today { background: var(--abricot); border-radius: 0 0 0 6rem; padding: 1.75rem 0 0 1.5rem; }
h1 { font-size: 2.25rem; }
.session { margin-top: 1.5rem; background: #fff6ec; border-radius: 3.5rem 0 0 5rem; padding: 2rem 1.5rem 2.25rem 2.25rem; }
.figure { display: none; --forme-2: #7b2450; --forme-1: #f7c598; }
.when { font-weight: 600; }
.session h2 { font-size: 1.75rem; margin: .375rem 0 .75rem; }
.session .btn { margin-top: 1.5rem; width: 100%; }
.later { padding: 2.25rem 1.5rem 0; display: grid; gap: .75rem; }
.later h2 { font-size: 1.375rem; margin-bottom: .25rem; }
.later a { display: grid; align-content: center; }
.later strong { font-weight: 600; font-size: 1.125rem; line-height: 1.3; }
.reply { background: var(--lilas); padding: 1.25rem 1.5rem; border-radius: 2.5rem 2.5rem 2.5rem .5rem; }
.module { background: var(--mousse); padding: 1.25rem 1.5rem; border-radius: .5rem 2.5rem 2.5rem; margin-left: 2rem; }
.question { padding: .75rem 1.5rem; text-decoration: none; }
.later .alert { display: inline-flex; align-items: center; justify-content: flex-start; gap: .625rem; padding-left: 1.5rem; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
nav { position: fixed; z-index: 5; inset: auto 0 0; display: grid; grid-template-columns: repeat(4, 1fr); background: #fff6ec; border-radius: 2rem 2rem 0 0; padding: .375rem .5rem calc(.375rem + env(safe-area-inset-bottom)); }
nav a { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .125rem; min-height: 3.75rem; font-size: .8125rem; font-weight: 500; border-radius: 1.75rem; }
nav a[aria-current] { background: var(--lilas); font-weight: 600; }
@media (min-width: 768px) {
  .today { padding: 2.5rem 0 0 4rem; border-radius: 0 0 0 12rem; }
  .session { padding: 3rem 3rem 3.5rem 4rem; border-radius: 6rem 0 0 10rem; }
  .session .btn { width: auto; }
  .later { padding: 2.5rem 4rem 0; }
}
@media (min-width: 1024px) {
  main { display: grid; grid-template-columns: 1.55fr 1fr; padding-bottom: 0; min-height: calc(100dvh - 7rem); }
  .today { display: flex; flex-direction: column; border-radius: 0 0 20rem; padding: 2.5rem 2.5rem 2.5rem 3rem; }
  .session { position: relative; flex: 1; border-radius: 0 0 17rem; margin: 1.5rem 0 0 -3rem; padding: 3.5rem 3rem 3rem 3rem; }
  h1 { font-size: 3rem; }
  .session h2 { font-size: 2.5rem; max-width: 26rem; }
  .session p { max-width: 26rem; }
  .figure { display: block; position: absolute; right: 4.5rem; bottom: 3rem; width: 15rem; }
  .later { align-content: start; padding: 3rem 3rem 3rem 2.5rem; }
  nav { position: static; display: flex; padding: .5rem 2rem; border-radius: 0; background: var(--abricot); }
  nav a { flex-direction: row; gap: .5rem; padding-inline: 1rem; min-height: 3rem; font-size: 1.0625rem; }
}
</style>
