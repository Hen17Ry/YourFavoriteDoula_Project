<script setup lang="ts">
/** « Comment ça marche » : quelques étapes, chacune avec son vrai écran, pris avec des données fictives. */
defineProps<{ home: '/espace' | '/doula' | '/admin' | '/relecture', items: { image: string, title: string, text: string, to?: string, link?: string }[] }>()
const { t } = useI18n()
useSeoMeta({ title: () => `${t('space.help')} · ${t('home.title')}`, robots: 'noindex' })
</script>

<template>
  <SpaceShell :home="home">
    <UiTop :title="t('space.help')" />
    <ol>
      <li
        v-for="item in items"
        :key="item.image"
      >
        <div>
          <h2>{{ item.title }}</h2>
          <p>{{ item.text }}</p>
          <NuxtLink
            v-if="item.to"
            class="lien"
            :to="item.to"
          >{{ item.link }}</NuxtLink>
        </div>
        <img
          :src="`/aide/${item.image}.webp`"
          width="960"
          height="600"
          loading="lazy"
          alt=""
        >
      </li>
    </ol>
    <slot />
  </SpaceShell>
</template>

<style scoped>
ol { display: grid; margin: 0; padding: 0; list-style: none; }
.facade li { max-width: none; }
li { display: grid; gap: 1rem; padding: 1.75rem 0; border-top: 1px solid var(--trait); }
li:first-child { padding-top: .5rem; border-top: 0; }
h2 { font-size: 1.25rem; }
p { max-width: 34em; margin-top: .375rem; color: var(--gris); }
.lien { margin-top: .25rem; }
img { display: block; width: 100%; height: auto; border: 1px solid var(--trait); border-radius: 13px; }
@media (min-width: 64rem) { li { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 3rem; align-items: center; } }
</style>
