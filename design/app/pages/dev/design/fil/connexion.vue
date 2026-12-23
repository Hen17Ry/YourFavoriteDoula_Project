<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/fil.css'
import '@fontsource-variable/ysabeau'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.index.login'), robots: 'noindex' })
</script>

<template>
  <div class="dev-design fil page">
    <DevMock />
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
        <!-- Le trait souligne le champ, puis rejoint le bouton -->
        <svg
          viewBox="0 0 400 90"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M399 0 C424 6 410 60 350 50 C300 42 330 14 352 34 C372 54 330 88 250 72 C180 58 120 60 96 90" />
        </svg>
        <button class="btn">
          {{ t('design.login.submit') }}
        </button>
      </form>
      <p class="new">
        {{ t('design.login.new') }}
        <NuxtLink to="/dev/design/fil">{{ t('design.landing.book') }}</NuxtLink>
      </p>
    </main>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; background: var(--brume); }
main { flex: 1; display: flex; flex-direction: column; justify-content: center; width: 100%; max-width: 34rem; padding: 3rem 1.5rem; }
h1 { font-size: clamp(3.25rem, 2rem + 6vw, 6rem); }
h1 + p { margin-top: 1rem; font-size: 1.3125rem; }
form { display: grid; justify-items: start; margin-top: 2.5rem; }
label { font-weight: 650; }
input { width: 100%; min-height: 3.25rem; padding: 0 .875rem; font: inherit; font-size: 1.375rem; background: var(--fond); border: 0; border-bottom: 2px solid var(--safran); border-radius: 0; }
svg { width: 100%; height: 5.5rem; margin-top: -1px; overflow: visible; }
path { fill: none; stroke: var(--safran); stroke-width: 2; vector-effect: non-scaling-stroke; }
.new { margin-top: 2.5rem; }
.new a { font-weight: 650; text-decoration: underline; text-underline-offset: 4px; display: inline-flex; align-items: center; }
@media (min-width: 768px) { main { margin-left: 12vw; } }
</style>
