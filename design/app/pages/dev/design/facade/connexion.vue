<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

const { t } = useI18n()
useMaquette(() => t('design.index.login'))
</script>

<template>
  <div class="dev-design facade page">
    <DevMock />
    <main>
      <div class="opening">
        <span
          class="shutter"
          aria-hidden="true"
        />
        <div class="window">
          <img
            class="logo"
            src="/logo/coeur-prune.svg"
            width="96"
            height="96"
            :alt="t('home.title')"
          >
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
        </div>
        <span
          class="shutter"
          aria-hidden="true"
        />
      </div>
      <p class="new">
        {{ t('design.login.new') }}
        <NuxtLink to="/dev/design/facade">{{ t('design.landing.book') }}</NuxtLink>
      </p>
    </main>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; background: var(--rose-clair); }
main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2rem 0 3rem; }
/* Une fenêtre éclairée dans une façade rose : le formulaire est la seule lumière de la page. */
.opening { display: flex; width: 100%; max-width: 58rem; justify-content: center; border-bottom: 14px solid var(--craie); }
.window { flex: 0 1 28rem; background: linear-gradient(var(--aube), var(--craie) 55%); border: 12px solid var(--craie); border-bottom: 0; padding: 3rem 1.25rem 2.5rem; }
.logo { display: block; width: auto; height: 6rem; margin-bottom: 1.25rem; }
.shutter { flex: 1 1 .75rem; max-width: 12rem; background: var(--rose); }
h1 { font-size: 2.5rem; }
h1 + p { margin-top: .75rem; }
form { display: grid; margin-top: 2rem; }
label { font-weight: 600; }
input { margin: .375rem 0 1.25rem; min-height: 3.25rem; padding: 0 .875rem; font: inherit; background: var(--craie); border: 2px solid var(--action); border-radius: 2px; width: 100%; }
.new { padding: 1.5rem 1.5rem 0; }
.new a { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; display: inline-flex; align-items: center; }
@media (min-width: 768px) {
  .shutter { border: 10px solid var(--rose); background: repeating-linear-gradient(var(--rose) 0 13px, var(--rose-clair) 13px 15px); }
  .window { padding: 4rem 2.5rem 3rem; }
}
</style>
