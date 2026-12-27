<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

/** L'espace d'un relecteur : les textes de son domaine, et rien d'autre. */
definePageMeta({ access: 'reviewer' })
const words = text.review
const { t, localeProperties } = useI18n()
useSeoMeta({ title: () => `${words.title} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/reviewer/overview')
const overview = useKept(data, error)
const day = (date: string) => formatLongDay(date, localeProperties.value.language)
const LISTS = ['todo', 'old', 'done'] as const
</script>

<template>
  <SpaceHome
    home="/relecture"
    :title="words.title"
    :text="`${words.domains[overview.reviewer.domains[0] as 'HEALTH']}. ${words.lead}`"
  >
    <p
      v-if="!overview.reviewer.publicName"
      class="notice"
    >
      {{ words.name.ask }} <NuxtLink
        class="lien"
        to="/relecture/compte?ouvrir=nom"
      >{{ words.name.link }}</NuxtLink>
    </p>
    <template
      v-for="key in LISTS"
      :key="key"
    >
      <section v-if="key === 'todo' || overview[key].length">
        <h2>{{ words[key] }}</h2>
        <p v-if="!overview[key].length">
          {{ words.none }}
        </p>
        <ul v-else>
          <li
            v-for="line in overview[key]"
            :key="line.id"
          >
            <NuxtLink
              class="lien"
              :to="`/relecture/${line.id}`"
            >{{ line.name }}</NuxtLink>
            <span>{{ key === 'todo' ? words.since.replace('{date}', day(line.since)) : words.states[line.state as 'APPROVED'] }}<template v-if="line.isOnline">, {{ words.online }}</template><template v-if="!line.canDecide">. {{ words.own }}</template></span>
          </li>
        </ul>
      </section>
    </template>
  </SpaceHome>
</template>

<style scoped>
.notice { margin: 1.5rem 0 0; }
section { margin-top: 2rem; }
h2 { font-size: 1.5rem; }
h2 + p { margin-top: .5rem; }
ul { margin-top: .5rem; }
li { display: grid; padding: .5rem 0; border-top: 2px solid var(--rose-clair); }
li .lien { justify-self: start; }
@media (min-width: 64rem) { li { grid-template-columns: 1fr auto; align-items: center; } }
</style>
