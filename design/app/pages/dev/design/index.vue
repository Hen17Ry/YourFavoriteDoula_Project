<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '~~/design/app/assets/facade.css'
import '@fontsource-variable/familjen-grotesk'

const { t } = useI18n()
useMaquette(() => t('design.index.title'))
</script>

<template>
  <main class="dev-design facade index">
    <h1>{{ t('design.index.title') }}</h1>
    <p>{{ t('design.index.intro') }}</p>
    <ul>
      <li><NuxtLink to="/dev/design/facade">{{ t('design.index.landing') }}</NuxtLink></li>
      <li><NuxtLink to="/dev/design/facade/navbars">{{ t('design.index.navbars') }}</NuxtLink></li>
      <li><NuxtLink to="/dev/design/facade/connexion">{{ t('design.index.login') }}</NuxtLink></li>
      <li><NuxtLink to="/dev/design/facade/espace">{{ t('design.index.home') }}</NuxtLink></li>
      <li
        v-for="ecran in ['programme', 'plan', 'questions']"
        :key="ecran"
      >
        <NuxtLink :to="`/dev/design/facade/application/${ecran}`">{{ t('design.index.screens') }} : {{ ecran }}</NuxtLink>
      </li>
    </ul>
  </main>
</template>

<style scoped>
.index { padding: 3rem 1.5rem; }
h1 { font-size: 2.5rem; }
h1 + p { margin: .75rem 0 2rem; }
a { display: inline-flex; align-items: center; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
</style>
