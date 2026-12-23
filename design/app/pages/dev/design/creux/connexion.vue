<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/creux.css'
import '@fontsource-variable/figtree'
import '@fontsource/young-serif'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.index.login'), robots: 'noindex' })
</script>

<template>
  <div class="dev-design creux">
    <DevMock />
    <div class="split">
      <div
        class="art"
        aria-hidden="true"
      >
        <CreuxFigure />
      </div>
      <main>
        <h1>{{ t('design.login.title') }}</h1>
        <p>{{ t('design.login.text') }}</p>
        <form @submit.prevent>
          <label for="email">{{ t('design.login.email') }}</label>
          <input
            id="email"
            type="email"
            name="email"
            autocomplete="email"
            required
          >
          <button class="btn">
            {{ t('design.login.submit') }}
          </button>
        </form>
        <p class="new">
          {{ t('design.login.new') }}
          <NuxtLink to="/dev/design/creux">{{ t('design.landing.book') }}</NuxtLink>
        </p>
      </main>
    </div>
  </div>
</template>

<style scoped>
.split { overflow: clip; }
.art { --forme-1: #fbe6d3; --forme-2: #7b2450; background: var(--mousse); height: 15rem; border-radius: 0 0 0 9rem; overflow: hidden; display: flex; justify-content: center; }
.art svg { width: 100%; height: 100%; padding: 1rem; }
main { padding: 2.25rem 1.5rem 3rem; max-width: 30rem; margin-inline: auto; }
h1 { font-size: 2.75rem; }
h1 + p { margin-top: .75rem; }
form { display: grid; margin-top: 1.75rem; }
label { font-weight: 600; }
input { margin: .375rem 0 1.25rem; min-height: 3.5rem; padding: 0 1.25rem; font: inherit; background: #fff; border: 2px solid var(--action); border-radius: 1.75rem; width: 100%; }
.new { margin-top: 1.75rem; }
.new a { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; display: inline-flex; align-items: center; }
@media (min-width: 768px) {
  .split { display: grid; grid-template-columns: 1fr 1fr; min-height: calc(100dvh - 2.75rem); }
  .art { height: auto; border-radius: 0 0 50% 0 / 0 0 38% 0; align-items: center; }
  .art svg { padding: 3rem; }
  main { align-self: center; padding: 3rem; margin: 0; }
}
</style>
