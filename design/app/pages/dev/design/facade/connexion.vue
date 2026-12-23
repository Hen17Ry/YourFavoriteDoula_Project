<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

const { t } = useI18n()
useSeoMeta({ title: () => t('design.index.login'), robots: 'noindex' })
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
.page { display: flex; flex-direction: column; background: var(--celadon); }
main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2rem 0 3rem; }
.opening { display: flex; width: 100%; max-width: 54rem; justify-content: center; border-bottom: 14px solid var(--encre); }
.window { flex: 0 1 27rem; background: var(--beurre-pale); border: 10px solid #fff; border-bottom: 0; padding: 3rem 1.5rem 2.5rem; }
.shutter { flex: 1 1 1.25rem; max-width: 12rem; background: var(--action); }
h1 { font-size: 2.5rem; }
h1 + p { margin-top: .75rem; }
form { display: grid; margin-top: 2rem; }
label { font-weight: 600; }
input { margin: .375rem 0 1.25rem; min-height: 3.25rem; padding: 0 .875rem; font: inherit; background: #fff; border: 2px solid var(--action); border-radius: 2px; width: 100%; }
.new { padding: 1.5rem 1.5rem 0; }
.new a { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; display: inline-flex; align-items: center; }
@media (min-width: 768px) { .shutter { border: 6px solid var(--action); background: repeating-linear-gradient(var(--action) 0 14px, var(--encre) 14px 17px); } .window { padding: 4rem 2.5rem 3rem; } }
</style>
