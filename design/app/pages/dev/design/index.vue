<script setup lang="ts">
import '~~/design/app/assets/design.css'
import '@fontsource-variable/figtree'

const { t: $t } = useI18n()
const directions = ['facade', 'creux', 'fil'] as const
useSeoMeta({ title: () => $t('design.index.title'), robots: 'noindex' })
</script>

<template>
  <main class="dev-design index">
    <h1>{{ $t('design.index.title') }}</h1>
    <p>{{ $t('design.index.intro') }}</p>
    <section
      v-for="direction in directions"
      :key="direction"
    >
      <h2>{{ $t(`design.${direction}.name`) }}</h2>
      <p>{{ $t(`design.${direction}.idea`) }}</p>
      <ul>
        <li><NuxtLink :to="`/dev/design/${direction}`">{{ $t('design.index.landing') }}</NuxtLink></li>
        <li><NuxtLink :to="`/dev/design/${direction}/connexion`">{{ $t('design.index.login') }}</NuxtLink></li>
        <li><NuxtLink :to="`/dev/design/${direction}/espace`">{{ $t('design.index.home') }}</NuxtLink></li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.index { --texte: 'Figtree Variable', sans-serif; --titre: var(--texte); --encre: #22302e; --fond: #fff; padding: 3rem 1.5rem; max-width: 44rem; }
h1 { font-size: 2rem; font-weight: 600; }
h2 { font-size: 1.375rem; font-weight: 600; }
section { margin-top: 2.5rem; }
a { display: inline-flex; align-items: center; text-decoration: underline; text-underline-offset: 4px; }
</style>
