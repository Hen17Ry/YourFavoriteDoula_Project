<script setup lang="ts">
import text from '~~/i18n/pages/editeur.fr.json'

/** L'espace d'un relecteur : à relire, déjà relu. Les textes de son domaine, et rien d'autre. */
definePageMeta({ access: 'reviewer' })
const words = text.review
const { t, localeProperties } = useI18n()
useSeoMeta({ title: () => `${words.title} · ${t('home.title')}`, robots: 'noindex' })
const { data, error } = await useFetch('/api/reviewer/overview')
const overview = useKept(data, error)
const day = (date: string) => formatLongDay(date, localeProperties.value.language)
const view = useFilter('vue', ['relus'])
type Line = typeof overview.value.todo[number]
/** Un texte relu il y a plus d'un an revient dans « À relire ». */
const todo = computed(() => [...overview.value.todo.map(line => ({ ...line, isOld: false })), ...overview.value.old.map(line => ({ ...line, isOld: true }))])
const lines = computed(() => view.value ? overview.value.done.map(line => ({ ...line, isOld: false })) : todo.value)
const describe = (line: Line & { isOld: boolean }) => [
  line.isOld ? words.old : view.value ? words.states[line.state as 'APPROVED'] : words.since.replace('{date}', day(line.since)),
  ...line.isOnline ? [words.online] : [],
].join(', ') + (line.canDecide || line.isOld || view.value ? '' : `. ${words.own}`)
</script>

<template>
  <SpaceShell home="/relecture">
    <UiTop
      :title="words.title"
      :text="`${words.domains[overview.reviewer.domains[0] as 'HEALTH']}. ${words.lead}`"
    />
    <p
      v-if="!overview.reviewer.publicName"
      class="notice"
    >
      {{ words.name.ask }} <NuxtLink
        class="lien"
        to="/relecture/compte?ouvrir=nom"
      >{{ words.name.link }}</NuxtLink>
    </p>
    <UiTabs
      :label="words.title"
      :tabs="[{ to: '/relecture', label: words.todo, count: todo.length, current: !view }, { to: '/relecture?vue=relus', label: words.done, current: Boolean(view) }]"
    />
    <UiEmpty
      v-if="!lines.length"
      icon="publication"
      :title="view ? words.noneDone : words.none"
      :text="view ? undefined : words.noneText"
    />
    <div
      v-else
      class="rows narrow"
    >
      <UiRow
        v-for="line in lines"
        :key="line.id"
        :title="line.name"
        :text="describe(line)"
        icon="contents"
        :tint="view ? 'sauge' : 'lilas'"
        :to="`/relecture/${line.id}`"
      />
    </div>
  </SpaceShell>
</template>

<style scoped>
.notice { margin: 0 0 1.5rem; }
</style>
